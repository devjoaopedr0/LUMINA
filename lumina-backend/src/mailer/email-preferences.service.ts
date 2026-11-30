import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmailPreference, Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { DEFAULT_PREFERENCES, PREFERENCE_KEYS, PREFERENCE_LABELS, PreferenceKey } from './email-catalog';
import { readUnsubscribeToken } from './unsubscribe-token';

export type Preferences = Record<PreferenceKey, boolean>;

const view = (row: EmailPreference | null): Preferences =>
  Object.fromEntries(PREFERENCE_KEYS.map((key) => [key, row ? row[key] : DEFAULT_PREFERENCES[key]])) as Preferences;

/** Só os e-mails não essenciais têm preferência; os essenciais não passam por aqui. */
@Injectable()
export class EmailPreferencesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async get(userId: string): Promise<Preferences> {
    return view(await this.guard(() => this.prisma.emailPreference.findUnique({ where: { userId } })));
  }

  async update(userId: string, patch: Partial<Preferences>, now = new Date()): Promise<Preferences> {
    const current = await this.guard(() => this.prisma.emailPreference.findUnique({ where: { userId } }));
    const changes: Partial<Preferences> = {};
    for (const key of PREFERENCE_KEYS) if (typeof patch[key] === 'boolean') changes[key] = patch[key];
    // A data do consentimento é a de quando ele foi dado, e some se for retirado.
    const consent = (key: PreferenceKey, since: Date | null | undefined) =>
      changes[key] === undefined ? undefined : changes[key] ? (since ?? now) : null;
    const data = {
      ...changes,
      newsConsentAt: consent('productNews', current?.newsConsentAt),
      promotionConsentAt: consent('promotions', current?.promotionConsentAt),
    };
    return view(await this.guard(() => this.prisma.emailPreference.upsert({ where: { userId }, update: data, create: { userId, ...data } })));
  }

  /** Pelo link do e-mail, sem login. Só desliga; nunca liga. */
  async unsubscribe(token: string, all: boolean): Promise<{ unsubscribed: string[] }> {
    const data = readUnsubscribeToken(this.config.get<string>('JWT_SECRET') as string, token);
    const user = data && (await this.prisma.user.findUnique({ where: { id: data.userId }, select: { id: true } }));
    if (!data || !user) throw new BadRequestException('Este link de descadastro não é válido.');
    const keys = all ? [...PREFERENCE_KEYS] : [data.key];
    await this.update(user.id, Object.fromEntries(keys.map((key) => [key, false])));
    return { unsubscribed: keys.map((key) => PREFERENCE_LABELS[key]) };
  }

  /** Antes de a migration ser aplicada, responde 503 em vez de erro interno. */
  private async guard<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2021') {
        throw new ServiceUnavailableException('As preferências de e-mail ainda não estão disponíveis.');
      }
      throw error;
    }
  }
}
