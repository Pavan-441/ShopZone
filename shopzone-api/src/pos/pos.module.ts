import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module';
import { PromosModule } from '../promos/promos.module';
import { SettingsModule } from '../settings/settings.module';
import { TaxModule } from '../tax/tax.module';
import { PosController } from './pos.controller';
import { PosService } from './pos.service';

@Module({
  imports: [InventoryModule, TaxModule, SettingsModule, PromosModule],
  controllers: [PosController],
  providers: [PosService],
  exports: [PosService],
})
export class PosModule {}
