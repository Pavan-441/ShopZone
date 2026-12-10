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
import { RequireModule } from '../common/decorators/require-module.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums/role.enum';
import { AdminKhataAdjustDto, KhataRepaymentDto } from './dto/khata.dto';
import { KhataService } from './khata.service';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class KhataController {
  constructor(private readonly khataService: KhataService) {}

  @Get('khata/my')
  getMyKhata(@CurrentUser() caller: AuthUser) {
    return this.khataService.getMyKhata(caller.id);
  }

  @Post('khata/my/pay')
  recordMyRepayment(@CurrentUser() caller: AuthUser, @Body() dto: KhataRepaymentDto) {
    return this.khataService.recordMyRepayment(caller.id, dto);
  }

  @Get('admin/khata')
  @UseGuards(ModuleAccessGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.CASHIER, Role.WAREHOUSE)
  @RequireModule('khata')
  listAllCustomers(@CurrentUser() caller: AuthUser) {
    return this.khataService.listAllCustomers(caller.storeId ?? 1);
  }

  @Get('admin/khata/:userId')
  @UseGuards(ModuleAccessGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.CASHIER, Role.WAREHOUSE)
  @RequireModule('khata')
  getCustomerKhata(@Param('userId', ParseIntPipe) userId: number) {
    return this.khataService.getCustomerKhata(userId);
  }

  @Post('admin/khata/:userId/adjust')
  @UseGuards(ModuleAccessGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.CASHIER, Role.WAREHOUSE)
  @RequireModule('khata')
  adjustCustomerKhata(
    @Param('userId', ParseIntPipe) userId: number,
    @Body() dto: AdminKhataAdjustDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.khataService.adjustCustomerKhata(userId, caller.id, dto);
  }
}
