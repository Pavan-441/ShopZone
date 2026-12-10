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
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ModuleAccessGuard } from '../auth/module-access.guard';
import { RolesGuard } from '../auth/roles.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { RequireModule } from '../common/decorators/require-module.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums/role.enum';
import { CloseShiftDto, CreatePosBillDto, CreatePosCustomerDto, OpenShiftDto, VoidPosBillDto } from './dto/pos.dto';
import { PosService } from './pos.service';

@Controller('pos')
@UseGuards(JwtAuthGuard, RolesGuard, ModuleAccessGuard)
@Roles(Role.ADMIN, Role.MANAGER, Role.CASHIER, Role.WAREHOUSE)
@RequireModule('pos')
export class PosController {
  constructor(private readonly posService: PosService) {}

  @Get('shifts/current')
  getCurrentShift(@CurrentUser() user: AuthUser) {
    return this.posService.getCurrentShift(user.id);
  }

  @Post('shifts/open')
  openShift(@CurrentUser() user: AuthUser, @Body() dto: OpenShiftDto) {
    return this.posService.openShift(user.id, dto, user.storeId ?? 1);
  }

  @Post('shifts/:id/close')
  closeShift(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
    @Body() dto: CloseShiftDto,
  ) {
    return this.posService.closeShift(id, user.id, dto);
  }

  @Get('lookup')
  lookupProduct(@Query('code') code = '', @CurrentUser() user: AuthUser) {
    return this.posService.lookupProduct(code, user.storeId ?? 1);
  }

  @Get('customers')
  searchCustomers(@Query('q') q = '', @CurrentUser() user: AuthUser) {
    return this.posService.searchCustomers(q, user.storeId ?? 1);
  }

  @Post('customers')
  createCustomer(@Body() dto: CreatePosCustomerDto, @CurrentUser() user: AuthUser) {
    return this.posService.createCustomer(dto, user.storeId ?? 1);
  }

  @Get('bills')
  listBills(@Query('status') status: string | undefined, @Query('shiftId') shiftId: string | undefined, @CurrentUser() user: AuthUser) {
    return this.posService.listBills(status, shiftId ? Number(shiftId) : undefined, user.storeId ?? 1);
  }

  @Get('bills/:id')
  getBill(@Param('id', ParseIntPipe) id: number) {
    return this.posService.getBill(id);
  }

  @Post('bills')
  createBill(@CurrentUser() user: AuthUser, @Body() dto: CreatePosBillDto) {
    return this.posService.createBill(user.id, dto);
  }

  @Put('bills/:id/complete')
  completeHeldBill(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreatePosBillDto,
  ) {
    return this.posService.completeHeldBill(id, user.id, dto);
  }

  @Put('bills/:id')
  updateBill(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreatePosBillDto,
  ) {
    return this.posService.updateBill(id, user.id, dto, user.storeId ?? 1);
  }

  @Post('bills/:id/void')
  voidBill(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
    @Body() dto: VoidPosBillDto,
  ) {
    return this.posService.voidBill(id, user.id, dto.reason, user.storeId ?? 1);
  }
}
