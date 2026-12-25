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
import { RequireModule } from '../common/decorators/require-module.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums/role.enum';
import { AnalyticsService } from './analytics.service';
import {
  CreateDraftPoDto,
  Gstr2aReconcileDto,
  PortalNumbersDto,
} from './dto/analytics.dto';

@Controller('analytics')
@UseGuards(JwtAuthGuard, RolesGuard, ModuleAccessGuard)
@Roles(Role.ADMIN, Role.MANAGER, Role.CASHIER, Role.WAREHOUSE)
@RequireModule('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Post('expiry-rescue/run')
  runExpiryRescue(@CurrentUser() caller: AuthUser) {
    return this.analyticsService.runExpiryRescue(
      new Date(),
      caller.storeId ?? 1,
    );
  }

  @Get('copilot')
  getCopilot(@CurrentUser() caller: AuthUser) {
    return this.analyticsService.getReorderCopilot(
      new Date(),
      caller.storeId ?? 1,
    );
  }

  @Post('copilot/draft-po')
  createDraftPo(
    @Body() dto: CreateDraftPoDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.analyticsService.createDraftPo(dto, caller.id);
  }

  @Get('pnl')
  getPnl(@CurrentUser() caller: AuthUser) {
    return this.analyticsService.getPnlReport(new Date(), caller.storeId ?? 1);
  }

  @Get('gst')
  getGst(@CurrentUser() caller: AuthUser, @Query('month') month?: string) {
    return this.analyticsService.getGstReport(month, caller.storeId ?? 1);
  }

  @Get('balance-sheet')
  getBalanceSheet(@CurrentUser() caller: AuthUser) {
    return this.analyticsService.getBalanceSheet(caller.storeId ?? 1);
  }

  @Get('ledger-book')
  getLedgerBook(
    @CurrentUser() caller: AuthUser,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('partyType') partyType?: string,
  ) {
    return this.analyticsService.getLedgerBook(
      from,
      to,
      partyType,
      caller.storeId ?? 1,
    );
  }

  @Get('einvoice/:source/:id')
  getEinvoice(
    @Param('source') source: string,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.analyticsService.getEinvoiceJson(source, id);
  }

  /** Records the numbers the government portal issued; nothing is generated here. */
  @Put('einvoice/:source/:id/numbers')
  @Roles(Role.ADMIN, Role.MANAGER)
  savePortalNumbers(
    @Param('source') source: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: PortalNumbersDto,
  ) {
    return this.analyticsService.savePortalNumbers(source, id, dto);
  }

  @Post('gstr2a/reconcile')
  reconcileGstr2a(
    @Body() dto: Gstr2aReconcileDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.analyticsService.reconcileGstr2a(dto, caller?.storeId ?? 1);
  }
}

@Controller('deals')
export class DealsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('clearance')
  getClearanceDeals() {
    // The store of this request: the signed-in caller's own store, or the one a visitor named with x-store-id.
    const storeId = currentStoreId() ?? DEFAULT_STORE_ID;
    return this.analyticsService.getClearanceDeals(new Date(), storeId);
  }
}

@Controller('admin/owner-overview')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN, Role.MANAGER)
export class OwnerOverviewController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get()
  getOverview(@CurrentUser() caller: AuthUser, @Query('days') days?: string) {
    return this.analyticsService.getOwnerOverview(caller.storeId ?? 1, days ? Number(days) : 7);
  }
}
