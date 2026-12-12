import { describe, expect, it } from 'vitest';
import { assertTestDataAllowed, isReservedTestEmail, testAccountsAllowed } from './test-data';

describe('dados de teste fora da produção', () => {
  it('reconhece os domínios reservados para teste', () => {
    for (const email of ['aluno.teste@lumina.dev', 'diretora@demo.lumina.dev', 'x@example.com', 'a@escola.test', 'b@foo.invalid']) {
      expect(isReservedTestEmail(email), email).toBe(true);
    }
    for (const email of ['aluno@gmail.com', 'admin@lumina.app', 'contato@escola.com.br', 'sem-arroba', 'x@notexample.com']) {
      expect(isReservedTestEmail(email), email).toBe(false);
    }
  });

  it('a API de produção só aceita conta de teste com liberação explícita', () => {
    expect(testAccountsAllowed({ NODE_ENV: 'development' })).toBe(true);
    expect(testAccountsAllowed({ NODE_ENV: 'production' })).toBe(false);
    expect(testAccountsAllowed({ NODE_ENV: 'production', LUMINA_ALLOW_TEST_DATA: '1' })).toBe(true);
  });

  it('os seeds param sem a liberação e sempre em produção', () => {
    expect(() => assertTestDataAllowed('seed', {})).toThrow(/LUMINA_ALLOW_TEST_DATA=1/);
    expect(() => assertTestDataAllowed('seed', { NODE_ENV: 'production', LUMINA_ALLOW_TEST_DATA: '1' })).toThrow(/NODE_ENV=production/);
    expect(() => assertTestDataAllowed('seed', { LUMINA_ALLOW_TEST_DATA: '1' })).not.toThrow();
  });
});
