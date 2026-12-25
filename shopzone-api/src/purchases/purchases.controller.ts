import { Body, Controller, Get, Param, ParseIntPipe, Post, Put, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ModuleAccessGuard } from '../auth/module-access.guard';
import { RolesGuard } from '../auth/roles.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { RequireModule, RequireOperation } from '../common/decorators/require-module.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums/role.enum';
import { CreatePurchaseBillDto, CreatePurchaseOrderDto, UpdatePoStatusDto } from './dto/purchase.dto';
import { PurchasesService } from './purchases.service';

@Controller('purchases')
@UseGuards(JwtAuthGuard, RolesGuard, ModuleAccessGuard)
@Roles(Role.ADMIN, Role.MANAGER, Role.WAREHOUSE, Role.CASHIER)
@RequireModule('purchases')
export class PurchasesController {
  constructor(private readonly purchasesService: PurchasesService) {}

  @Get('orders')
  @RequireOperation('purchaseOrder.view')
  listOrders(@CurrentUser() caller: AuthUser) {
    return this.purchasesService.listOrders(caller.storeId ?? 1);
  }

  @Post('orders')
  @RequireOperation('purchaseOrder.create')
  createOrder(@Body() dto: CreatePurchaseOrderDto, @CurrentUser() caller: AuthUser) {
    return this.purchasesService.createOrder(dto, caller.id);
  }

  @Put('orders/:id/status')
  @RequireOperation('purchaseOrder.update')
  updateOrderStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdatePoStatusDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.purchasesService.updateOrderStatus(id, dto.status, caller.storeId ?? 1);
  }

  @Get('bills')
  @RequireOperation('purchaseBill.view')
  listBills(@CurrentUser() caller: AuthUser) {
    return this.purchasesService.listBills(caller.storeId ?? 1);
  }

  @Post('bills')
  @RequireOperation('purchaseBill.create')
  createBill(@Body() dto: CreatePurchaseBillDto, @CurrentUser() caller: AuthUser) {
    return this.purchasesService.createBill(dto, caller.id);
  }
}
