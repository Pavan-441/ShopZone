import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ModuleAccessGuard } from '../auth/module-access.guard';
import { RolesGuard } from '../auth/roles.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { RequireModule, RequireOperation } from '../common/decorators/require-module.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums/role.enum';
import { assertOperation } from '../common/role-access';
import type { RoleOperation } from '../settings/role-operations';
import {
  CloseShiftDto,
  CreatePosBillDto,
  CreatePosCustomerDto,
  ExchangePosBillDto,
  ListPosCustomersDto,
  OpenShiftDto,
  VoidPosBillDto,
} from './dto/pos.dto';
import {
  PosCustomersService,
  type PosCustomerPage,
} from './pos-customers.service';
import { PosPricingService } from './pos-pricing.service';
import { PosShiftsService } from './pos-shifts.service';
import { PosService } from './pos.service';

@Controller('pos')
@UseGuards(JwtAuthGuard, RolesGuard, ModuleAccessGuard)
@Roles(Role.ADMIN, Role.MANAGER, Role.CASHIER, Role.WAREHOUSE)
@RequireModule('pos')
export class PosController {
  constructor(
    private readonly posService: PosService,
    private readonly shifts: PosShiftsService,
    private readonly customers: PosCustomersService,
    private readonly pricing: PosPricingService,
  ) {}

  /** Holding again or discarding a held bill is part of billing; changing a completed one needs its own permission. */
  private async assertMayChange(
    billId: number,
    user: AuthUser,
    completed: RoleOperation,
  ): Promise<void> {
    if (!user.customRolePermissions) return;
    const { status } = await this.posService.getBill(billId);
    assertOperation(user, status === 'HELD' ? 'posBill.create' : completed);
  }

  @Get('shifts/current')
  getCurrentShift(@CurrentUser() user: AuthUser) {
    return this.shifts.getCurrentShift(user.id);
  }

  @Post('shifts/open')
  @RequireOperation('posBill.create')
  openShift(@CurrentUser() user: AuthUser, @Body() dto: OpenShiftDto) {
    return this.shifts.openShift(user.id, dto, user.storeId ?? 1);
  }

  @Post('shifts/:id/close')
  @RequireOperation('posBill.create')
  closeShift(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
    @Body() dto: CloseShiftDto,
  ) {
    return this.shifts.closeShift(id, user.id, dto);
  }

  @Get('lookup')
  lookupProduct(@Query('code') code = '', @CurrentUser() user: AuthUser) {
    return this.pricing.lookupProduct(code, user.storeId ?? 1);
  }

  /** Must stay above any `GET customers/:id`, which would take "list" for an id. */
  @Get('customers/list')
  listCustomers(
    @Query() query: ListPosCustomersDto,
    @CurrentUser() user: AuthUser,
  ): Promise<PosCustomerPage> {
    return this.customers.listCustomers(query.q, query.page, user.storeId ?? 1);
  }

  @Get('customers')
  searchCustomers(@Query('q') q = '', @CurrentUser() user: AuthUser) {
    return this.customers.searchCustomers(q, user.storeId ?? 1);
  }

  @Get('customers/:id')
  getCustomer(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
  ) {
    return this.customers.getCustomer(id, user.storeId ?? 1);
  }

  @Post('customers')
  @RequireOperation('posCustomer.create')
  createCustomer(@Body() dto: CreatePosCustomerDto, @CurrentUser() user: AuthUser) {
    return this.customers.createCustomer(dto, user.storeId ?? 1);
  }

  @Put('customers/:id')
  @RequireOperation('posCustomer.update')
  updateCustomer(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreatePosCustomerDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.customers.updateCustomer(id, dto, user.storeId ?? 1);
  }

  @Get('bills')
  listBills(@Query('status') status: string | undefined, @Query('shiftId') shiftId: string | undefined, @CurrentUser() user: AuthUser) {
    return this.posService.listBills(status, shiftId ? Number(shiftId) : undefined, user.storeId ?? 1);
  }

  @Get('bills/:id')
  getBill(@Param('id', ParseIntPipe) id: number) {
    return this.posService.getBill(id);
  }

  /** What a bill would cost right now, with the scheme or clearance price of every line. Saves nothing. */
  @Post('quote')
  @RequireOperation('posBill.create', 'posBill.update')
  @HttpCode(HttpStatus.OK)
  quote(@CurrentUser() user: AuthUser, @Body() dto: CreatePosBillDto) {
    return this.pricing.quote(dto, user.storeId ?? 1);
  }

  @Post('bills')
  @RequireOperation('posBill.create')
  createBill(@CurrentUser() user: AuthUser, @Body() dto: CreatePosBillDto) {
    return this.posService.createBill(user.id, dto, user.storeId ?? 1);
  }

  @Put('bills/:id/complete')
  @RequireOperation('posBill.create')
  completeHeldBill(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreatePosBillDto,
  ) {
    return this.posService.completeHeldBill(id, user.id, dto, user.storeId ?? 1);
  }

  @Put('bills/:id')
  @RequireOperation('posBill.create', 'posBill.update')
  async updateBill(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreatePosBillDto,
  ) {
    await this.assertMayChange(id, user, 'posBill.update');
    return this.posService.updateBill(id, user.id, dto, user.storeId ?? 1);
  }

  @Post('bills/:id/void')
  @RequireOperation('posBill.create', 'posBill.authorize')
  async voidBill(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
    @Body() dto: VoidPosBillDto,
  ) {
    await this.assertMayChange(id, user, 'posBill.authorize');
    return this.posService.voidBill(id, user.id, dto.reason);
  }

  @Post('bills/:id/exchange')
  @RequireOperation('posExchange.create')
  exchangeBill(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
    @Body() dto: ExchangePosBillDto,
  ) {
    return this.posService.exchangeBill(id, user.id, dto, user.storeId ?? 1);
  }
}
