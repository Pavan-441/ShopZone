import { Module } from '@nestjs/common';
import { PurchasesModule } from '../purchases/purchases.module';
import { AnalyticsController, DealsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';

@Module({
  imports: [PurchasesModule],
  controllers: [AnalyticsController, DealsController],
  providers: [AnalyticsService],
})
export class AnalyticsModule {}
