import { Body, Controller, Get, Param, ParseIntPipe, Post, Put, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums/role.enum';
import { CreatePurchaseBillDto, CreatePurchaseOrderDto, UpdatePoStatusDto } from './dto/purchase.dto';
import { PurchasesService } from './purchases.service';

@Controller('purchases')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN, Role.MANAGER, Role.WAREHOUSE)
export class PurchasesController {
  constructor(private readonly purchasesService: PurchasesService) {}

  @Get('orders')
  listOrders() {
    return this.purchasesService.listOrders();
  }

  @Post('orders')
  createOrder(@Body() dto: CreatePurchaseOrderDto, @CurrentUser() caller: AuthUser) {
    return this.purchasesService.createOrder(dto, caller.id);
  }

  @Put('orders/:id/status')
  updateOrderStatus(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdatePoStatusDto) {
    return this.purchasesService.updateOrderStatus(id, dto.status);
  }

  @Get('bills')
  listBills() {
    return this.purchasesService.listBills();
  }

  @Post('bills')
  createBill(@Body() dto: CreatePurchaseBillDto, @CurrentUser() caller: AuthUser) {
    return this.purchasesService.createBill(dto, caller.id);
  }
}
