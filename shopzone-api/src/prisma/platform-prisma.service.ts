import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

/**
 * The database client with NO store filter. It owns the one connection and can read and write every store's rows.
 *
 * Inject it only where work is deliberately not tied to one store, and say why at the injection site:
 * logging in (the store is not known yet), loading the signed-in user, creating and renewing stores, the public
 * invoice check, payment-id lookups (payment ids are unique across all stores), and start-up maintenance.
 * Everything else uses `PrismaService`, which is scoped to the request's store.
 */
@Injectable()
export class PlatformPrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
