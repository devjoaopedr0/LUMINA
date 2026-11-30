import { createHmac, timingSafeEqual } from 'node:crypto';
import { PREFERENCE_KEYS, PreferenceKey } from './email-catalog';

/**
 * Link de descadastro: funciona sem login e não expira. O token só permite
 * desligar e-mails não essenciais daquela pessoa; não dá acesso à conta.
 * A chave é derivada do JWT_SECRET com um rótulo próprio, então um token
 * destes nunca serve como token de login, nem o contrário.
 */
const sign = (secret: string, body: string) =>
  createHmac('sha256', createHmac('sha256', secret).update('email-unsubscribe-v1').digest()).update(body).digest();

export function createUnsubscribeToken(secret: string, userId: string, key: PreferenceKey): string {
  const body = `${userId}.${key}`;
  return `${body}.${sign(secret, body).toString('base64url')}`;
}

export function readUnsubscribeToken(secret: string, token: string): { userId: string; key: PreferenceKey } | null {
  const match = /^([0-9a-f-]{36})\.([A-Za-z]{1,30})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!match) return null;
  const [, userId, key, signature] = match;
  const expected = sign(secret, `${userId}.${key}`);
  const received = Buffer.from(signature, 'base64url');
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) return null;
  return (PREFERENCE_KEYS as readonly string[]).includes(key) ? { userId, key: key as PreferenceKey } : null;
}
