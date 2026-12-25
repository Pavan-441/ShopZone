import { Body, Controller, Get, Param, ParseIntPipe, Post, Put, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ModuleAccessGuard } from '../auth/module-access.guard';
import { RolesGuard } from '../auth/roles.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { RequireModule } from '../common/decorators/require-module.decorator';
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
  listOrders(@CurrentUser() caller: AuthUser) {
    return this.purchasesService.listOrders(caller.storeId ?? 1);
  }

  @Post('orders')
  createOrder(@Body() dto: CreatePurchaseOrderDto, @CurrentUser() caller: AuthUser) {
    return this.purchasesService.createOrder(dto, caller.id);
  }

  @Put('orders/:id/status')
  updateOrderStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdatePoStatusDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.purchasesService.updateOrderStatus(id, dto.status, caller.storeId ?? 1);
  }

  @Get('bills')
  listBills(@CurrentUser() caller: AuthUser) {
    return this.purchasesService.listBills(caller.storeId ?? 1);
  }

  @Post('bills')
  createBill(@Body() dto: CreatePurchaseBillDto, @CurrentUser() caller: AuthUser) {
    return this.purchasesService.createBill(dto, caller.id);
  }
}
