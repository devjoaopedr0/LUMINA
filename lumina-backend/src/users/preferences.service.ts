import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { pickPreferences, type UserPreferences } from './preferences';

@Injectable()
export class PreferencesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Só o que a pessoa escolheu; o app completa com os padrões. */
  async get(userId: string): Promise<UserPreferences> {
    const row = await this.guard(() => this.prisma.userPreference.findUnique({ where: { userId } }));
    return pickPreferences((row?.data as object | null) ?? {});
  }

  async update(userId: string, patch: UserPreferences): Promise<UserPreferences> {
    const data = { ...(await this.get(userId)), ...pickPreferences(patch) };
    // Ida e volta pelo JSON: tira as classes do DTO, que o Prisma não grava.
    const json = JSON.parse(JSON.stringify(data)) as Prisma.InputJsonObject;
    await this.guard(() => this.prisma.userPreference.upsert({ where: { userId }, update: { data: json }, create: { userId, data: json } }));
    return data;
  }

  /** Antes de a migration ser aplicada, responde 503 e o app guarda só no aparelho. */
  private async guard<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2021') {
        throw new ServiceUnavailableException('A personalização ainda não está disponível na conta.');
      }
      throw error;
    }
  }
}
