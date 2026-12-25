import { Module } from '@nestjs/common';
import { PurchasesModule } from '../purchases/purchases.module';
import { AnalyticsController, DealsController, OwnerOverviewController } from './analytics.controller';
import { FinancialReportsService } from './financial-reports.service';
import { GstFilingService } from './gst-filing.service';
import { OwnerOverviewService } from './owner-overview.service';
import { StockInsightsService } from './stock-insights.service';

@Module({
  imports: [PurchasesModule],
  controllers: [AnalyticsController, DealsController, OwnerOverviewController],
  providers: [StockInsightsService, FinancialReportsService, GstFilingService, OwnerOverviewService],
})
export class AnalyticsModule {}
