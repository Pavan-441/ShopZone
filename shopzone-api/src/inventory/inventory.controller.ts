import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums/role.enum';
import { AdjustStockDto, CreateBatchDto } from './dto/inventory.dto';
import { InventoryService } from './inventory.service';

@Controller('inventory')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN, Role.MANAGER, Role.WAREHOUSE)
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get('batches')
  listBatches(@Query('productId') productId?: string, @Query('status') status?: string) {
    return this.inventoryService.listBatches(productId ? Number(productId) : undefined, status);
  }

  @Post('batches')
  addBatch(@Body() dto: CreateBatchDto, @CurrentUser() caller: AuthUser) {
    return this.inventoryService.addBatch(dto, caller.id);
  }

  @Post('adjust')
  adjust(@Body() dto: AdjustStockDto, @CurrentUser() caller: AuthUser) {
    return this.inventoryService.adjustStock(dto, caller.id);
  }

  @Get('movements')
  listMovements(@Query('productId') productId?: string) {
    return this.inventoryService.listMovements(productId ? Number(productId) : undefined);
  }

  @Get('alerts')
  getAlerts() {
    return this.inventoryService.getAlerts();
  }
}
