import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Workspace, WorkspaceMemberStatus } from '@prisma/client';
import { WorkspacesRepository } from '../workspaces/workspaces.repository';
import { QUESTION_PERMISSIONS } from './question-permissions.constants';

/** E-mail institucional que identifica o banco de questões central do Lumina.
 * O seed cria a Institution "Lumina" com este e-mail e o Workspace do banco
 * vinculado a ela — é por este identificador estável que o access service
 * reconhece o banco público. */
export const QUESTION_BANK_INSTITUTION_EMAIL = 'banco@lumina.app';

/**
 * Controle de acesso do banco de questões, baseado no sistema de papéis já
 * existente (WorkspaceMember -> Role -> RolePermission -> Permission).
 *
 * O banco central ("Banco de Questões Lumina") é um Workspace INSTITUTION
 * público: QUALQUER usuário autenticado pode ler, responder e favoritar as
 * questões dele. Escrever (criar/editar/excluir/importar) exige ser membro
 * ativo com a permissão QUESTION_MANAGE ou ter conta do tipo ADMIN (equipe
 * interna, que é quem abre a tela do Banco Multibancas no app).
 *
 * Nos demais workspaces (pessoal e institucionais) o comportamento é o
 * anterior:
 * - "use": ver, responder e favoritar — qualquer membro ATIVO;
 * - "manage": criar, editar, excluir e importar — dono do workspace pessoal
 *   (acesso implícito) ou membro com a permissão QUESTION_MANAGE.
 *
 * Falha de acesso a uma questão específica vira 404 (não revela existência);
 * tentativa de gerenciar o banco público sem permissão recebe 403.
 */
@Injectable()
export class QuestionAccessService {
  /** O banco central quase nunca muda e é lido em quase toda rota de questões. */
  private static readonly BANK_TTL_MS = 5 * 60_000;
  private bankCache: { workspace: Workspace; expiresAt: number } | null = null;

  constructor(private readonly workspacesRepository: WorkspacesRepository) {}

  /** Workspace pessoal do usuário, sem lançar erro quando não existir. */
  getPersonalWorkspace(userId: string): Promise<Workspace | null> {
    return this.workspacesRepository.findPersonalByUserId(userId);
  }

  /** Workspace pessoal do usuário — o destino padrão de questões nesta fase. */
  async getPersonalWorkspaceOrThrow(userId: string): Promise<Workspace> {
    const workspace = await this.getPersonalWorkspace(userId);
    if (!workspace) {
      throw new NotFoundException('Workspace pessoal não encontrado para este usuário.');
    }
    return workspace;
  }

  /** Workspace do banco central de questões (criado pelo seed). Nulo quando
   * o banco ainda não foi semeado. */
  async getBankWorkspace(): Promise<Workspace | null> {
    if (this.bankCache && Date.now() < this.bankCache.expiresAt) return this.bankCache.workspace;
    const workspace = await this.workspacesRepository.findBankWorkspace(QUESTION_BANK_INSTITUTION_EMAIL);
    // "Ainda não semeado" não fica guardado: o banco aparece assim que o seed rodar.
    this.bankCache = workspace ? { workspace, expiresAt: Date.now() + QuestionAccessService.BANK_TTL_MS } : null;
    return workspace;
  }

  /** true quando o workspace é o banco central público. */
  async isBankWorkspace(workspaceId: string): Promise<boolean> {
    const bank = await this.getBankWorkspace();
    return bank?.id === workspaceId;
  }

  /** Garante que o usuário pode usar (ver/responder/favoritar) questões do
   * workspace. O banco central é público para usuários autenticados; nos
   * demais workspaces, apenas membros ATIVOS — quem não pertence ao workspace
   * não deve nem saber que a questão existe. */
  async assertCanUse(userId: string, workspaceId: string): Promise<void> {
    if (await this.isBankWorkspace(workspaceId)) {
      return;
    }
    const membership = await this.workspacesRepository.findMembership(userId, workspaceId);
    if (!membership || membership.status !== WorkspaceMemberStatus.ACTIVE) {
      throw new NotFoundException('Questão não encontrada.');
    }
  }

  /** Garante capacidade de gerenciar (criar/editar/excluir/importar) questões
   * no workspace. Banco central => exige ser membro ativo com QUESTION_MANAGE
   * (senão, 403). Pessoal => o usuário é o dono. Institucional => precisa da
   * permissão QUESTION_MANAGE no cargo. */
  async assertCanManage(userId: string, workspaceId: string): Promise<void> {
    if (await this.isBankAdmin(userId, workspaceId)) return;
    const membership = await this.workspacesRepository.findMembership(userId, workspaceId);
    if (!membership || membership.status !== WorkspaceMemberStatus.ACTIVE) {
      if (await this.isBankWorkspace(workspaceId)) {
        throw new ForbiddenException(
          'Você não tem permissão para gerenciar questões do banco de questões.',
        );
      }
      throw new NotFoundException('Questão não encontrada.');
    }

    if (membership.workspace.type === 'PERSONAL') {
      return;
    }

    const hasManagePermission = membership.role.rolePermissions.some(
      (rp) => rp.permission.code === QUESTION_PERMISSIONS.MANAGE,
    );
    if (!hasManagePermission) {
      throw new ForbiddenException(
        'Você não tem permissão para gerenciar questões neste workspace.',
      );
    }
  }

  /** Versão booleana (não lança) da checagem de gerenciamento — usada para
   * expor a flag `canManage` nas respostas da API. */
  async hasManagePermission(userId: string, workspaceId: string): Promise<boolean> {
    if (await this.isBankAdmin(userId, workspaceId)) return true;
    const membership = await this.workspacesRepository.findMembership(userId, workspaceId);
    if (!membership || membership.status !== WorkspaceMemberStatus.ACTIVE) {
      return false;
    }
    if (membership.workspace.type === 'PERSONAL') {
      return true;
    }
    return membership.role.rolePermissions.some(
      (rp) => rp.permission.code === QUESTION_PERMISSIONS.MANAGE,
    );
  }

  /** Conta ADMIN gerencia o banco central mesmo sem ser membro dele: o app
   * libera a tela do Banco Multibancas pelo tipo de conta, e a API acompanha
   * (decisão de 08/12/2026). Nos outros espaços, vale só o cargo. */
  private async isBankAdmin(userId: string, workspaceId: string): Promise<boolean> {
    if (!(await this.isBankWorkspace(workspaceId))) return false;
    return this.workspacesRepository.isAdminAccount(userId);
  }
}
