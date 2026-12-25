import type { NextFunction, Request, Response } from 'express';
import { parsePaymentMode } from '../../payments/payment-mode';
import { MIN_SECRET_LENGTH, isDevOrTest, isStrongJwtSecret } from './jwt-secret';

/**
 * Problems with the payment configuration, one message each (empty when it is safe to start).
 *
 * - `PAYMENT_MODE` must be `sandbox`, `live` or `disabled` when set, and must be set explicitly in production.
 * - Production may not run in `sandbox`: that mode accepts test payment ids, i.e. free "paid" orders.
 * - `live` needs the Razorpay live key pair, a webhook secret, and a strong `JWT_SECRET`.
 */
export function paymentConfigProblems(env: NodeJS.ProcessEnv): readonly string[] {
  const rawMode = env.PAYMENT_MODE?.trim() ?? '';
  const mode = parsePaymentMode(rawMode);
  const isProd = (env.NODE_ENV ?? '').toLowerCase() === 'production';

  if (rawMode !== '' && mode === undefined) return ['PAYMENT_MODE must be one of: sandbox, live, disabled'];
  if (isProd && mode === undefined) return ['PAYMENT_MODE must be set to "live" or "disabled" in production'];
  if (isProd && mode === 'sandbox') return ['PAYMENT_MODE=sandbox is not allowed in production (it accepts fake payments)'];
  if (mode !== 'live') return [];

  const keyId = (env.RAZORPAY_KEY_ID ?? '').trim();
  const problems: readonly string[] = [
    keyId.startsWith('rzp_live_') ? '' : 'RAZORPAY_KEY_ID must be a live key (rzp_live_…) when PAYMENT_MODE=live',
    (env.RAZORPAY_KEY_SECRET ?? '').trim() ? '' : 'RAZORPAY_KEY_SECRET is required when PAYMENT_MODE=live',
    (env.RAZORPAY_WEBHOOK_SECRET ?? '').trim() ? '' : 'RAZORPAY_WEBHOOK_SECRET is required when PAYMENT_MODE=live',
    isStrongJwtSecret((env.JWT_SECRET ?? '').trim()) ? '' : `JWT_SECRET must be a strong secret (>= ${MIN_SECRET_LENGTH} chars) when PAYMENT_MODE=live`,
  ];
  return problems.filter((message) => message !== '');
}

/**
 * Startup Boot Guard:
 * Fails fast before NestFactory.create() if critical environment secrets are missing.
 *
 * `JWT_SECRET` must be a strong value of your own on every server. Only when `NODE_ENV` is explicitly `development` or
 * `test` may it be left out (a random one is then used until the next restart); a known or short value is never accepted.
 */
export function assertBootConfig(env: NodeJS.ProcessEnv = process.env): void {
  if (!env.DATABASE_URL || !env.DATABASE_URL.trim()) {
    throw new Error('Boot Guard: DATABASE_URL environment variable is required');
  }

  const secret = (env.JWT_SECRET ?? '').trim();
  const mayBeMissing = secret === '' && isDevOrTest(env.NODE_ENV);
  if (!mayBeMissing && !isStrongJwtSecret(secret)) {
    throw new Error(
      `Boot Guard: JWT_SECRET must be your own random secret of at least ${MIN_SECRET_LENGTH} characters (the example value from this repository is refused). Create one with: openssl rand -hex 48`,
    );
  }

  const paymentProblems = paymentConfigProblems(env);
  if (paymentProblems.length > 0) {
    throw new Error(`Boot Guard: ${paymentProblems.join('; ')}`);
  }
}

/**
 * Baseline HTTP security headers middleware (equivalent to Helmet defaults).
 */
export function securityHeadersMiddleware(
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
}
