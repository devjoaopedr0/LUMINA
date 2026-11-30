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
