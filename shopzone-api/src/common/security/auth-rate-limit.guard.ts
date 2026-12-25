import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import type { Request, Response } from 'express';

const WINDOW_MS = 5 * 60_000;
const MAX_ATTEMPTS = 25;
const MAX_TRACKED = 500;

/**
 * At most 25 tries per visitor address in 5 minutes on each sign-in, sign-up and password-reset handler.
 *
 * It is attached to the handler, not to a list of paths, so an alias (`/login`), a trailing slash or different letter
 * case all count against the same limit. Counts live in memory per API instance; the per-account lockout in
 * `AuthThrottleService` is the limit that survives restarts and is shared.
 */
@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  private readonly tries = new Map<string, number[]>();

  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const address = request.ip ?? request.socket.remoteAddress ?? 'unknown';
    const key = `${address}:${context.getHandler().name}`;
    const now = Date.now();
    const recent = (this.tries.get(key) ?? []).filter(
      (at) => now - at < WINDOW_MS,
    );

    if (recent.length >= MAX_ATTEMPTS) {
      const waitMs = WINDOW_MS - (now - recent[0]);
      http
        .getResponse<Response>()
        .setHeader(
          'Retry-After',
          String(Math.max(1, Math.ceil(waitMs / 1000))),
        );
      throw new HttpException(
        'Too many authentication attempts. Please wait a few minutes and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    this.tries.set(key, [...recent, now]);
    if (this.tries.size > MAX_TRACKED) this.forgetOld(now);
    return true;
  }

  private forgetOld(now: number): void {
    for (const [key, times] of this.tries) {
      if (times.every((at) => now - at >= WINDOW_MS)) this.tries.delete(key);
    }
  }
}
