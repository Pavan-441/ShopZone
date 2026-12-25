import { Module } from '@nestjs/common';
import { PurchasesModule } from '../purchases/purchases.module';
import { AnalyticsController, DealsController, OwnerOverviewController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';

@Module({
  imports: [PurchasesModule],
  controllers: [AnalyticsController, DealsController, OwnerOverviewController],
  providers: [AnalyticsService],
})
export class AnalyticsModule {}
