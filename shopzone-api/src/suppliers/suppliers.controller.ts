import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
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
import { SupplierDto, SupplierPaymentDto } from './dto/supplier.dto';
import { SuppliersService } from './suppliers.service';

@Controller('suppliers')
@UseGuards(JwtAuthGuard, RolesGuard, ModuleAccessGuard)
@Roles(Role.ADMIN, Role.MANAGER, Role.WAREHOUSE, Role.CASHIER)
@RequireModule('purchases')
export class SuppliersController {
  constructor(private readonly suppliersService: SuppliersService) {}

  @Get()
  findAll(@CurrentUser() caller: AuthUser) {
    return this.suppliersService.findAll(caller.storeId ?? 1);
  }

  @Post()
  @RequireOperation('supplier.create')
  create(@Body() dto: SupplierDto, @CurrentUser() caller: AuthUser) {
    return this.suppliersService.create(dto, caller.storeId ?? 1);
  }

  @Put(':id')
  @RequireOperation('supplier.update')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: SupplierDto, @CurrentUser() caller: AuthUser) {
    return this.suppliersService.update(id, dto, caller.storeId ?? 1);
  }

  @Delete(':id')
  @RequireOperation('supplier.update')
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() caller: AuthUser) {
    return this.suppliersService.remove(id, caller.storeId ?? 1);
  }

  @Get(':id/ledger')
  @RequireOperation('supplierLedger.view')
  getLedger(@Param('id', ParseIntPipe) id: number, @CurrentUser() caller: AuthUser) {
    return this.suppliersService.getLedger(id, caller.storeId ?? 1);
  }

  @Post(':id/payments')
  @RequireOperation('supplierPayment.create')
  recordPayment(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SupplierPaymentDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.suppliersService.recordPayment(id, dto, caller.id, caller.storeId ?? 1);
  }
}
