import { Global, Module } from '@nestjs/common';
import { PlatformPrismaService } from './platform-prisma.service';
import { PrismaService, createScopedPrisma } from './prisma.service';

@Global()
@Module({
  providers: [
    PlatformPrismaService,
    {
      provide: PrismaService,
      useFactory: createScopedPrisma,
      inject: [PlatformPrismaService],
    },
  ],
  exports: [PrismaService, PlatformPrismaService],
})
export class PrismaModule {}
