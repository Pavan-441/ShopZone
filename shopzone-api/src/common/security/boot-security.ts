import type { NextFunction, Request, Response } from 'express';

const DEV_DEFAULT_SECRET = 'shopzone-dev-jwt-secret-change-in-production-2026';

/**
 * Startup Boot Guard (modeled on Kuber startup-validation):
 * Fails fast before NestFactory.create() if critical environment secrets are missing.
 */
export function assertBootConfig(env: NodeJS.ProcessEnv = process.env): void {
  if (!env.DATABASE_URL || !env.DATABASE_URL.trim()) {
    throw new Error('Boot Guard: DATABASE_URL environment variable is required');
  }

  const isProd = (env.NODE_ENV ?? '').toLowerCase() === 'production';
  if (isProd) {
    const secret = (env.JWT_SECRET ?? '').trim();
    if (!secret || secret === DEV_DEFAULT_SECRET || secret.length < 32) {
      throw new Error(
        'Boot Guard: JWT_SECRET must be set to a strong secret (>= 32 chars) in production',
      );
    }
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
