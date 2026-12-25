import { PrismaClient } from '@prisma/client';
import { decimalAsNumber } from './decimal-as-number';

/** The one database connection, with money columns read back as plain numbers (see `decimal-as-number.ts`). */
export function createPlatformPrisma() {
  return new PrismaClient().$extends(decimalAsNumber);
}

type PlatformClient = ReturnType<typeof createPlatformPrisma>;

/**
 * The database client with NO store filter. It owns the one connection and can read and write every store's rows.
 *
 * Inject it only where work is deliberately not tied to one store, and say why at the injection site:
 * logging in (the store is not known yet), loading the signed-in user, creating and renewing stores, the public
 * invoice check, payment-id lookups (payment ids are unique across all stores), and start-up maintenance.
 * Everything else uses `PrismaService`, which is scoped to the request's store.
 *
 * The class is the injection token; the interface gives it the extended client's exact type. The object is built by
 * `createPlatformPrisma` in `PrismaModule`, which also disconnects it on shutdown.
 */
/* eslint-disable @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type -- deliberate: the interface gives the token class the extended client's exact type (see above) */
export abstract class PlatformPrismaService {}
export interface PlatformPrismaService extends PlatformClient {}
/* eslint-enable @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type */
