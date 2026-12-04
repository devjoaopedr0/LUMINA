import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { SharedLimitsService } from '../common/shared-limits.service';
import { PrismaService } from '../database/prisma.service';
import { EXPORT_HIDDEN_FIELDS, USER_LINKS, delegateName } from './account-data';

const MAX_ROWS_PER_TABLE = 20_000;
const EXPORTS_PER_DAY = 5;

type Delegate = { findMany: (args: object) => Promise<Array<Record<string, unknown>>> };

/** Valor que pode ir para o JSON: sem arquivos (Bytes) e com BigInt como texto. */
function clean(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (EXPORT_HIDDEN_FIELDS.has(key)) continue;
    if (value instanceof Uint8Array) out[key] = `[arquivo de ${value.length} bytes, não incluído]`;
    else if (typeof value === 'bigint') out[key] = value.toString();
    else out[key] = value;
  }
  return out;
}

/** Cópia dos dados da pessoa (LGPD, art. 18, II e V), em JSON. */
@Injectable()
export class AccountExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly limits: SharedLimitsService,
  ) {}

  async export(userId: string, now = new Date()) {
    if (!(await this.limits.allow('account-export', userId, EXPORTS_PER_DAY, 24 * 60 * 60_000))) {
      throw new HttpException('Você já baixou seus dados várias vezes hoje. Tente amanhã.', HttpStatus.TOO_MANY_REQUESTS);
    }
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const data: Record<string, unknown> = {};
    const truncated: string[] = [];
    for (const link of USER_LINKS.filter((l) => l.exported)) {
      const delegate = (this.prisma as unknown as Record<string, Delegate>)[delegateName(link.model)];
      const rows = await delegate.findMany({ where: { [link.field]: userId, ...link.where }, take: MAX_ROWS_PER_TABLE + 1 });
      if (!rows.length) continue;
      if (rows.length > MAX_ROWS_PER_TABLE) truncated.push(link.model);
      const key = USER_LINKS.filter((l) => l.model === link.model && l.exported).length > 1 ? `${link.model}.${link.field}` : link.model;
      data[key] = rows.slice(0, MAX_ROWS_PER_TABLE).map(clean);
    }
    // Sem a tabela (migration pendente), a cópia sai do mesmo jeito.
    const accessLogs = await this.prisma.accessLog
      .findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: MAX_ROWS_PER_TABLE })
      .catch(() => []);
    const trialRequests = await this.prisma.trialRequest.findMany({ where: { userId } }).catch(() => []);
    return {
      geradoEm: now.toISOString(),
      aviso: 'Cópia dos seus dados na Lumina. Arquivos (fotos e PDFs) não estão incluídos. Guarde este arquivo em local seguro.',
      conta: clean(user as unknown as Record<string, unknown>),
      registrosDeAcesso: accessLogs.map((row) => clean(row as unknown as Record<string, unknown>)),
      ...(trialRequests.length ? { pedidoDeTeste: trialRequests.map((row) => clean(row as unknown as Record<string, unknown>)) } : {}),
      dados: data,
      ...(truncated.length ? { incompletos: truncated } : {}),
    };
  }
}
