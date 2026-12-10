import { Prisma } from '@prisma/client';
import { requireStoreId } from '../common/store-context';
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

/**
 * The database client every normal service receives. It is scoped to the store of the current request: each query
 * is rewritten (see `store-scope.ts`) so it can only see and change that store's rows, and a call made with no
 * store set is refused.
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
): ScopedClient {
  return buildScopedClient(platform);
}
