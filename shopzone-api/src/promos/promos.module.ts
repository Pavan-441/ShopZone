import { Global, Module } from '@nestjs/common';
import { PromosController } from './promos.controller';
import { PromosService } from './promos.service';

@Global()
@Module({
  controllers: [PromosController],
  providers: [PromosService],
  exports: [PromosService],
})
export class PromosModule {}
