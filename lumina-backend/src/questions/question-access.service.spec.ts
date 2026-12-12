import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkspacesRepository } from '../workspaces/workspaces.repository';
import { QuestionAccessService } from './question-access.service';

describe('QuestionAccessService: banco central em memória', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('consulta uma vez a cada 5 minutos', async () => {
    vi.useFakeTimers();
    const findBankWorkspace = vi.fn(async () => ({ id: 'bank' }));
    const access = new QuestionAccessService({ findBankWorkspace } as unknown as WorkspacesRepository);
    await access.getBankWorkspace();
    expect(await access.isBankWorkspace('bank')).toBe(true);
    expect(findBankWorkspace).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5 * 60_000 + 1);
    await access.getBankWorkspace();
    expect(findBankWorkspace).toHaveBeenCalledTimes(2);
  });

  it('não guarda a ausência: o banco aparece assim que é semeado', async () => {
    const findBankWorkspace = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'bank' });
    const access = new QuestionAccessService({ findBankWorkspace } as unknown as WorkspacesRepository);
    expect(await access.getBankWorkspace()).toBeNull();
    expect(await access.getBankWorkspace()).toEqual({ id: 'bank' });
  });
});

describe('QuestionAccessService: conta ADMIN no banco central', () => {
  const repo = (isAdmin: boolean) => ({
    findBankWorkspace: vi.fn(async () => ({ id: 'bank' })),
    isAdminAccount: vi.fn(async () => isAdmin),
    findMembership: vi.fn(async () => null),
  }) as unknown as WorkspacesRepository;

  it('admin gerencia o banco sem ser membro', async () => {
    const access = new QuestionAccessService(repo(true));
    await expect(access.assertCanManage('u', 'bank')).resolves.toBeUndefined();
    expect(await access.hasManagePermission('u', 'bank')).toBe(true);
  });

  it('quem não é admin nem membro recebe 403 no banco', async () => {
    const access = new QuestionAccessService(repo(false));
    await expect(access.assertCanManage('u', 'bank')).rejects.toThrow('banco de questões');
    expect(await access.hasManagePermission('u', 'bank')).toBe(false);
  });

  it('ser admin não abre outros espaços', async () => {
    const access = new QuestionAccessService(repo(true));
    await expect(access.assertCanManage('u', 'outro')).rejects.toThrow('Questão não encontrada');
  });
});
