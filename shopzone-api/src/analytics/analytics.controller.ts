import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { DEFAULT_STORE_ID, currentStoreId } from '../common/store-context';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ModuleAccessGuard } from '../auth/module-access.guard';
import { RolesGuard } from '../auth/roles.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { RequireModule, RequireOperation } from '../common/decorators/require-module.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums/role.enum';
import {
  CreateDraftPoDto,
  Gstr2aReconcileDto,
  PortalNumbersDto,
} from './dto/analytics.dto';
import { FinancialReportsService } from './financial-reports.service';
import { GstFilingService } from './gst-filing.service';
import { OwnerOverviewService } from './owner-overview.service';
import { StockInsightsService } from './stock-insights.service';

@Controller('analytics')
@UseGuards(JwtAuthGuard, RolesGuard, ModuleAccessGuard)
@Roles(Role.ADMIN, Role.MANAGER, Role.CASHIER, Role.WAREHOUSE)
@RequireModule('analytics')
export class AnalyticsController {
  constructor(
    private readonly stock: StockInsightsService,
    private readonly reports: FinancialReportsService,
    private readonly gstFiling: GstFilingService,
  ) {}

  @Post('expiry-rescue/run')
  @RequireOperation('expiryRescue.authorize')
  runExpiryRescue(@CurrentUser() caller: AuthUser) {
    return this.stock.runExpiryRescue(
      new Date(),
      caller.storeId ?? 1,
    );
  }

  @Get('copilot')
  @RequireOperation('reorder.view')
  getCopilot(@CurrentUser() caller: AuthUser) {
    return this.stock.getReorderCopilot(
      new Date(),
      caller.storeId ?? 1,
    );
  }

  @Post('copilot/draft-po')
  @RequireOperation('purchaseOrder.create')
  createDraftPo(
    @Body() dto: CreateDraftPoDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.stock.createDraftPo(dto, caller.id);
  }

  @Get('pnl')
  @RequireOperation('profitReport.view')
  getPnl(@CurrentUser() caller: AuthUser) {
    return this.reports.getPnlReport(new Date(), caller.storeId ?? 1);
  }

  @Get('gst')
  @RequireOperation('gstReport.view')
  getGst(@CurrentUser() caller: AuthUser, @Query('month') month?: string) {
    return this.reports.getGstReport(month, caller.storeId ?? 1);
  }

  @Get('balance-sheet')
  @RequireOperation('balanceSheet.view')
  getBalanceSheet(@CurrentUser() caller: AuthUser) {
    return this.reports.getBalanceSheet(caller.storeId ?? 1);
  }

  @Get('ledger-book')
  @RequireOperation('ledgerBook.view')
  getLedgerBook(
    @CurrentUser() caller: AuthUser,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('partyType') partyType?: string,
  ) {
    return this.reports.getLedgerBook(
      from,
      to,
      partyType,
      caller.storeId ?? 1,
    );
  }

  @Get('einvoice/:source/:id')
  @RequireOperation('einvoice.view')
  getEinvoice(
    @Param('source') source: string,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.gstFiling.getEinvoiceJson(source, id);
  }

  /** Records the numbers the government portal issued; nothing is generated here. */
  @Put('einvoice/:source/:id/numbers')
  @RequireOperation('einvoice.update')
  @Roles(Role.ADMIN, Role.MANAGER)
  savePortalNumbers(
    @Param('source') source: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: PortalNumbersDto,
  ) {
    return this.gstFiling.savePortalNumbers(source, id, dto);
  }

  @Post('gstr2a/reconcile')
  @RequireOperation('gstr2a.view')
  reconcileGstr2a(
    @Body() dto: Gstr2aReconcileDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.gstFiling.reconcileGstr2a(dto, caller?.storeId ?? 1);
  }
}

@Controller('deals')
export class DealsController {
  constructor(private readonly stock: StockInsightsService) {}

  @Get('clearance')
  getClearanceDeals() {
    // The store of this request: the signed-in caller's own store, or the one a visitor named with x-store-id.
    const storeId = currentStoreId() ?? DEFAULT_STORE_ID;
    return this.stock.getClearanceDeals(new Date(), storeId);
  }
}

@Controller('admin/owner-overview')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN, Role.MANAGER)
export class OwnerOverviewController {
  constructor(private readonly overview: OwnerOverviewService) {}

  @Get()
  getOverview(@CurrentUser() caller: AuthUser, @Query('days') days?: string) {
    return this.overview.getOwnerOverview(caller.storeId ?? 1, days ? Number(days) : 7);
  }
}
