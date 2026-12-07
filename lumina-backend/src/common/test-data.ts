/**
 * Dados de teste fora da produção.
 *
 * Contas de teste e de demonstração usam domínios reservados (lumina.dev e os
 * da RFC 2606), assim a auditoria as separa dos dados reais sem adivinhar.
 * A API de produção recusa cadastro nesses domínios, e os seeds só rodam com
 * LUMINA_ALLOW_TEST_DATA=1 e fora de NODE_ENV=production.
 */
const RESERVED_DOMAINS = ['lumina.dev', 'example.com', 'example.org', 'example.net'];
const RESERVED_TLDS = ['test', 'example', 'invalid', 'localhost'];

export function isReservedTestEmail(email: string): boolean {
  const domain = email.trim().toLowerCase().split('@')[1] ?? '';
  if (!domain) return false;
  if (RESERVED_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`))) return true;
  return RESERVED_TLDS.includes(domain.split('.').pop() ?? '');
}

type Env = Record<string, string | undefined>;

/** A API de produção aceita e-mail reservado só quando a liberação é explícita. */
export function testAccountsAllowed(env: Env): boolean {
  return env.NODE_ENV !== 'production' || env.LUMINA_ALLOW_TEST_DATA === '1';
}

/** Os seeds de teste e de demonstração param aqui se a execução não for intencional. */
export function assertTestDataAllowed(script: string, env: Env = process.env): void {
  if (env.NODE_ENV === 'production') {
    throw new Error(`${script}: recusado com NODE_ENV=production. Dados de teste não entram na produção.`);
  }
  if (env.LUMINA_ALLOW_TEST_DATA !== '1') {
    throw new Error(
      `${script}: este script cria dados de teste no banco do DATABASE_URL. ` +
        'Confira o banco e rode de novo com LUMINA_ALLOW_TEST_DATA=1.',
    );
  }
}
