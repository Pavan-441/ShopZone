import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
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
import { AdminKhataAdjustDto, KhataReceiptDto } from './dto/khata.dto';
import { KhataService } from './khata.service';

/**
 * Khata is a shop-counter feature. Every route is for staff: online customers have no khata, and nobody can change a
 * balance on their own word.
 */
@Controller('admin/khata')
@UseGuards(JwtAuthGuard, RolesGuard, ModuleAccessGuard)
@RequireModule('khata')
export class KhataController {
  constructor(private readonly khataService: KhataService) {}

  @Get()
  @Roles(Role.ADMIN, Role.MANAGER, Role.CASHIER, Role.WAREHOUSE)
  listAllCustomers(@CurrentUser() caller: AuthUser) {
    return this.khataService.listAllCustomers(caller.storeId ?? 1);
  }

  @Get(':userId')
  @Roles(Role.ADMIN, Role.MANAGER, Role.CASHIER, Role.WAREHOUSE)
  getCustomerKhata(
    @Param('userId', ParseIntPipe) userId: number,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.khataService.getCustomerKhata(userId, caller.storeId ?? 1);
  }

  /** Money received from the customer; never more than they owe. */
  @Post(':userId/receipts')
  @RequireOperation('khataReceipt.create')
  @Roles(Role.ADMIN, Role.MANAGER, Role.CASHIER)
  recordReceipt(
    @Param('userId', ParseIntPipe) userId: number,
    @Body() dto: KhataReceiptDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.khataService.recordReceipt(userId, caller.id, dto);
  }

  /** A correction without money. Cashiers cannot do this: it can write off a debt. */
  @Post(':userId/adjust')
  @RequireOperation('khataCorrection.authorize')
  @Roles(Role.ADMIN, Role.MANAGER)
  adjustCustomerKhata(
    @Param('userId', ParseIntPipe) userId: number,
    @Body() dto: AdminKhataAdjustDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.khataService.adjustCustomerKhata(userId, caller.id, dto);
  }
}
