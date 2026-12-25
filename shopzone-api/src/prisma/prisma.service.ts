import { Prisma } from '@prisma/client';
import { requireStoreId } from '../common/store-context';
import { retryOnDeadlock } from './deadlock-retry';
import { PlatformPrismaService } from './platform-prisma.service';
import { assertEveryModelHasRule, scopeOperation } from './store-scope';

function buildScopedClient(platform: PlatformPrismaService) {
  assertEveryModelHasRule(
    Prisma.dmmf.datamodel.models.map((model) => model.name),
  );
  return platform.$extends({
    name: 'store-scope',
    query: {
      $allModels: {
        $allOperations({ model, operation, args, query }) {
          const storeId = requireStoreId(`${model}.${operation}`);
          return query(scopeOperation(model, operation, args, storeId));
        },
      },
    },
  });
}

type ScopedClient = ReturnType<typeof buildScopedClient>;

/** The scoped client, except that a transaction MySQL aborts in a deadlock is run again (see `deadlock-retry.ts`). */
function withDeadlockRetry(scoped: ScopedClient) {
  return scoped.$extends({
    name: 'deadlock-retry',
    client: {
      // Always `scoped.$transaction`, never the platform client's: `work` must be handed the store-scoped client.
      $transaction<T>(
        work: (tx: StoreTransaction) => Promise<T>,
        options?: Parameters<typeof scoped.$transaction>[1],
      ): Promise<T> {
        return retryOnDeadlock(() => scoped.$transaction(work, options));
      },
    },
  });
}

/**
 * The database client every normal service receives. It is scoped to the store of the current request: each query
 * is rewritten (see `store-scope.ts`) so it can only see and change that store's rows, and a call made with no
 * store set is refused.
 *
 * The callback of `$transaction` may run more than once: when MySQL aborts a transaction in a deadlock, nothing of it is
 * saved and all of it runs again. So a callback must not do anything outside `tx` (send mail, call a payment service),
 * except write an audit entry after its last change.
 *
 * The class is the injection token; the interface below gives it the exact type of the scoped client (which is not
 * a plain `PrismaClient`). The real object is built once by `createScopedPrisma` in `PrismaModule`.
 */
/* eslint-disable @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type -- deliberate: the interface gives the token class the scoped client's exact type (see above) */
export abstract class PrismaService {}
export interface PrismaService extends ScopedClient {}
/* eslint-enable @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type */

/** The client handed to the callback of `prisma.$transaction(async (tx) => ...)`; every call on it is store-scoped too. */
export type StoreTransaction = Omit<
  ScopedClient,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$extends' | '$use'
>;

export function createScopedPrisma(
  platform: PlatformPrismaService,
): ReturnType<typeof withDeadlockRetry> {
  return withDeadlockRetry(buildScopedClient(platform));
}
