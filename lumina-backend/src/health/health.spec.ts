import { describe, expect, it } from 'vitest';
import { healthReport, type HealthInputs } from './health.module';

const base: HealthInputs = {
  database: { ok: true, latencyMs: 12 },
  aiProvider: 'gemini',
  email: { mode: 'full', provider: 'brevo', problem: null },
  storageDriver: 'supabase',
  production: true,
};

describe('saúde dos serviços', () => {
  it('tudo configurado: ok', () => {
    const r = healthReport(base);
    expect(r.status).toBe('ok');
    expect(r.services.database).toMatchObject({ state: 'ok', essential: true, latencyMs: 12 });
  });

  it('opcional fora não derruba: degraded', () => {
    const r = healthReport({ ...base, aiProvider: 'mock', storageDriver: 'none' });
    expect(r.status).toBe('degraded');
    expect(r.services.ai.state).toBe('off');
    expect(r.services.storage.state).toBe('off');
    expect(r.services.database.state).toBe('ok');
  });

  it('banco fora: down, mesmo com o resto certo', () => {
    expect(healthReport({ ...base, database: { ok: false, latencyMs: null } }).status).toBe('down');
  });

  it('e-mail: problema de configuração, só verificação ou desligado', () => {
    expect(healthReport({ ...base, email: { mode: 'full', provider: 'brevo', problem: 'sem chave' } }).services.email).toMatchObject({ state: 'misconfigured', detail: 'sem chave' });
    expect(healthReport({ ...base, email: { mode: 'auth-only', provider: 'resend', problem: null } }).services.email.state).toBe('limited');
    expect(healthReport({ ...base, email: { mode: 'off', provider: 'preview', problem: null } }).services.email.state).toBe('off');
  });

  it('pasta local em produção é erro de configuração; em desenvolvimento, limitada', () => {
    expect(healthReport({ ...base, storageDriver: 'local' }).services.storage.state).toBe('misconfigured');
    expect(healthReport({ ...base, storageDriver: 'local', production: false }).services.storage.state).toBe('limited');
  });

  it('não expõe chaves', () => {
    expect(JSON.stringify(healthReport(base))).not.toMatch(/key|secret|token/i);
  });
});
