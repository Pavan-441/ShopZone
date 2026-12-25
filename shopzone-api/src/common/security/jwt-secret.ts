import { randomBytes } from 'crypto';

export const MIN_SECRET_LENGTH = 32;

/** Values printed in this repository at some point. Anyone can sign a Super Admin token with them, so they are refused. */
const PUBLIC_SECRETS: readonly string[] = [
  'shopzone-dev-jwt-secret-change-in-production-2026',
  'replace-with-a-long-random-secret-at-least-32-chars',
];

export const isStrongJwtSecret = (secret: string): boolean =>
  secret.length >= MIN_SECRET_LENGTH && !PUBLIC_SECRETS.includes(secret);

export const isDevOrTest = (nodeEnv: string | undefined): boolean =>
  ['development', 'test'].includes((nodeEnv ?? '').trim().toLowerCase());

/** Used only when no secret is set in development or test: random per process, so it is never a known value. */
const processSecret = randomBytes(48).toString('hex');

/**
 * The signing secret. There is deliberately no fallback value in the code: `assertBootConfig` stops the API from starting
 * without a strong `JWT_SECRET`, except when `NODE_ENV` is explicitly `development` or `test`, where a missing secret
 * becomes a random one and everybody is signed out on restart.
 */
export function jwtSecret(config: { get(key: string): unknown }): string {
  const raw = config.get('JWT_SECRET');
  const secret = typeof raw === 'string' ? raw.trim() : '';
  return secret === '' ? processSecret : secret;
}

const UNIT_SECONDS: Readonly<Record<string, number>> = {
  s: 1,
  m: 60,
  h: 3600,
  d: 86_400,
};

/** `7d`, `12h`, `30m`, `45s` or plain seconds, as seconds. */
export function lifetimeSeconds(raw: string): number {
  const match = /^(\d+)\s*([smhd]?)$/.exec(raw.trim());
  const seconds = match
    ? Number(match[1]) * (UNIT_SECONDS[match[2] || 's'] ?? 0)
    : 0;
  if (seconds <= 0)
    throw new Error('JWT_EXPIRES_IN must look like 7d, 12h, 30m or 3600');
  return seconds;
}
