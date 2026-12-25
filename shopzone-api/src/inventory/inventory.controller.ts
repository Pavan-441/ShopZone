import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ModuleAccessGuard } from '../auth/module-access.guard';
import { RolesGuard } from '../auth/roles.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { RequireModule, RequireOperation } from '../common/decorators/require-module.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums/role.enum';
import { AdjustStockDto, CreateBatchDto } from './dto/inventory.dto';
import { InventoryService } from './inventory.service';

@Controller('inventory')
@UseGuards(JwtAuthGuard, RolesGuard, ModuleAccessGuard)
@Roles(Role.ADMIN, Role.MANAGER, Role.WAREHOUSE, Role.CASHIER)
@RequireModule('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get('batches')
  listBatches(
    @CurrentUser() caller: AuthUser,
    @Query('productId') productId?: string,
    @Query('status') status?: string,
  ) {
    return this.inventoryService.listBatches(
      productId ? Number(productId) : undefined,
      status,
      caller.storeId ?? 1,
    );
  }

  @Post('batches')
  @RequireOperation('stockBatch.create')
  addBatch(@Body() dto: CreateBatchDto, @CurrentUser() caller: AuthUser) {
    return this.inventoryService.addBatch(dto, caller.id);
  }

  @Post('adjust')
  @RequireOperation('stockAdjustment.create')
  adjust(@Body() dto: AdjustStockDto, @CurrentUser() caller: AuthUser) {
    return this.inventoryService.adjustStock(dto, caller.id, caller.storeId ?? 1);
  }

  @Get('movements')
  @RequireOperation('stockMovement.view')
  listMovements(@CurrentUser() caller: AuthUser, @Query('productId') productId?: string) {
    return this.inventoryService.listMovements(
      productId ? Number(productId) : undefined,
      caller.storeId ?? 1,
    );
  }

  @Get('alerts')
  getAlerts(@CurrentUser() caller: AuthUser) {
    return this.inventoryService.getAlerts(caller.storeId ?? 1);
  }
}
