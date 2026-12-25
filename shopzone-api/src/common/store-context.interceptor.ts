import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
  NotFoundException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Observable, from, mergeMap, throwError } from 'rxjs';
import { AuditService } from '../audit/audit.service';
import { PlatformPrismaService } from '../prisma/platform-prisma.service';
import type { AuthUser } from './decorators/current-user.decorator';
import { DEFAULT_STORE_ID, runInStore } from './store-context';
import {
  StoreIdentity,
  identityFromTokenPayload,
  isPlatformAdmin,
  resolveRequestStore,
} from './store-scope';

interface RequestLike {
  user?: AuthUser;
  /** Set here for public routes; read with `@ViewerRole()`. */
  viewerRole?: AuthUser['role'];
  method: string;
  originalUrl?: string;
  headers: Record<string, string | string[] | undefined>;
}

/**
 * Sets the store for every request, after the login guards have run and before any controller code.
 *
 * Everything the request does afterwards (including everything it awaits) happens inside that store, and the scoped
 * database client refuses any query made outside one. The store comes from the signed-in user's account, never from
 * the browser, with one exception: the platform owner may name a store with `x-store-id` to support it. That is
 * checked (the store must exist) and every change made that way is logged.
 */
@Injectable()
export class StoreContextInterceptor implements NestInterceptor {
  private readonly logger = new Logger('StoreContext');

  // Checking that a store exists is not itself store-scoped, so it uses the platform client.
  constructor(
    private readonly platform: PlatformPrismaService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
  ) {}

  /**
   * The caller's identity for choosing a store. On guarded routes this is the user the login guard loaded. On public
   * routes (the storefront catalogue) nobody loaded one, so a valid token, if the caller sent one, is read here:
   * a signed-in person is kept in their own store instead of being able to browse another with a header.
   */
  private identify(request: RequestLike): StoreIdentity | undefined {
    if (request.user) return request.user;
    const authorization = request.headers.authorization;
    const token =
      typeof authorization === 'string' && authorization.startsWith('Bearer ')
        ? authorization.slice(7)
        : undefined;
    if (!token) return undefined;
    try {
      return identityFromTokenPayload(
        this.jwt.verify<Record<string, unknown>>(token),
      );
    } catch {
      return undefined;
    }
  }

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<RequestLike>();
    const identity = this.identify(request);
    request.viewerRole = identity?.role;
    const storeId = resolveRequestStore(
      identity,
      request.headers['x-store-id'],
    );

    let supporting = false;
    // Set when the platform owner is about to CHANGE another store's data; recorded in that store's audit log.
    let support:
      { actorId: number; actorRole: string; action: string } | undefined;
    if (identity) {
      const home = identity.homeStoreId ?? identity.storeId ?? DEFAULT_STORE_ID;
      supporting = isPlatformAdmin(identity) && storeId !== home;
      const { user } = request;
      if (user) {
        user.homeStoreId = home;
        // From here on `user.storeId` is the store this request works in, so every service that reads it agrees.
        user.storeId = storeId;
        if (supporting && request.method !== 'GET') {
          this.logger.warn(
            `Platform admin ${user.id} is changing store ${storeId}: ${request.method} ${request.originalUrl ?? ''}`,
          );
          support = {
            actorId: user.id,
            actorRole: user.role,
            action: `${request.method} ${request.originalUrl ?? ''}`,
          };
        }
      }
    }

    const run = (): Observable<unknown> =>
      new Observable((subscriber) =>
        runInStore(storeId, () => next.handle().subscribe(subscriber)),
      );

    // A change made by the platform owner inside another store is written to that store's audit log before it runs,
    // so there is no unrecorded support write. (Reading is not recorded.)
    const recordSupport = (): Observable<unknown> => {
      if (!support) return run();
      const entry = support;
      return from(
        runInStore(storeId, () =>
          this.audit.log({
            storeId,
            actorId: entry.actorId,
            actorRole: entry.actorRole,
            action: 'PLATFORM_SUPPORT_CHANGE',
            entityType: 'SUPPORT_REQUEST',
            entityId: entry.action.slice(0, 60),
          }),
        ),
      ).pipe(mergeMap(() => run()));
    };

    if (!supporting) return run();
    return from(
      this.platform.storeSettings.count({ where: { id: BigInt(storeId) } }),
    ).pipe(
      mergeMap((found) =>
        found === 0
          ? throwError(
              () => new NotFoundException(`Store ${storeId} not found`),
            )
          : recordSupport(),
      ),
    );
  }
}
