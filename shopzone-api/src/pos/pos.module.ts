import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module';
import { PromosModule } from '../promos/promos.module';
import { SettingsModule } from '../settings/settings.module';
import { TaxModule } from '../tax/tax.module';
import { PosController } from './pos.controller';
import { PosBillLinesService } from './pos-bill-lines.service';
import { PosBillMoneyService } from './pos-bill-money.service';
import { PosCustomersService } from './pos-customers.service';
import { PosPricingService } from './pos-pricing.service';
import { PosShiftsService } from './pos-shifts.service';
import { PosService } from './pos.service';

@Module({
  imports: [InventoryModule, TaxModule, SettingsModule, PromosModule],
  controllers: [PosController],
  providers: [
    PosService,
    PosShiftsService,
    PosCustomersService,
    PosPricingService,
    PosBillLinesService,
    PosBillMoneyService,
  ],
  exports: [PosService],
})
export class PosModule {}
