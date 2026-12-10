import type { NextFunction, Request, Response } from 'express';
import { parsePaymentMode } from '../../payments/payment-mode';

const DEV_DEFAULT_SECRET = 'shopzone-dev-jwt-secret-change-in-production-2026';

const MIN_SECRET_LENGTH = 32;

const isStrongJwtSecret = (secret: string): boolean => secret.length >= MIN_SECRET_LENGTH && secret !== DEV_DEFAULT_SECRET;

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
 * Startup Boot Guard (modeled on Kuber startup-validation):
 * Fails fast before NestFactory.create() if critical environment secrets are missing.
 */
export function assertBootConfig(env: NodeJS.ProcessEnv = process.env): void {
  if (!env.DATABASE_URL || !env.DATABASE_URL.trim()) {
    throw new Error('Boot Guard: DATABASE_URL environment variable is required');
  }

  const isProd = (env.NODE_ENV ?? '').toLowerCase() === 'production';
  if (isProd && !isStrongJwtSecret((env.JWT_SECRET ?? '').trim())) {
    throw new Error(
      `Boot Guard: JWT_SECRET must be set to a strong secret (>= ${MIN_SECRET_LENGTH} chars) in production`,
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

const AUTH_RATE_LIMIT_PATHS = new Set(['/auth/login', '/auth/admin/login', '/auth/register']);
const WINDOW_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS = 25;
const buckets = new Map<string, number[]>();

/**
 * Sliding-window rate limiter for authentication endpoints to prevent brute-force attacks.
 */
export function authRateLimitMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (req.method !== 'POST' || !AUTH_RATE_LIMIT_PATHS.has(req.path)) {
    next();
    return;
  }

  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  const key = `${ip}:${req.path}`;
  const now = Date.now();
  const recent = (buckets.get(key) ?? []).filter((ts) => now - ts < WINDOW_MS);

  if (recent.length >= MAX_ATTEMPTS) {
    const oldest = recent[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((WINDOW_MS - (now - oldest)) / 1000));
    res.setHeader('Retry-After', String(retryAfterSec));
    res.status(429).json({
      statusCode: 429,
      error: 'Too Many Requests',
      message: 'Too many authentication attempts. Please wait a few minutes and try again.',
    });
    return;
  }

  recent.push(now);
  buckets.set(key, recent);
  next();
}
