import {
  Global,
  Inject,
  Module,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import {
  PlatformPrismaService,
  createPlatformPrisma,
} from './platform-prisma.service';
import { PrismaService, createScopedPrisma } from './prisma.service';

@Global()
@Module({
  providers: [
    { provide: PlatformPrismaService, useFactory: createPlatformPrisma },
    {
      provide: PrismaService,
      useFactory: createScopedPrisma,
      inject: [PlatformPrismaService],
    },
  ],
  exports: [PrismaService, PlatformPrismaService],
})
export class PrismaModule implements OnModuleInit, OnModuleDestroy {
  constructor(
    @Inject(PlatformPrismaService)
    private readonly platform: PlatformPrismaService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.platform.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.platform.$disconnect();
  }
}
