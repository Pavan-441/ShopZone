import { Body, Controller, Get, Param, ParseIntPipe, Post, Put, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ModuleAccessGuard } from '../auth/module-access.guard';
import { RolesGuard } from '../auth/roles.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { SuperAdminOnly } from '../common/decorators/require-module.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums/role.enum';
import { CreateTenantDto, RenewTenantDto, UpdateTenantDto } from './dto/tenants.dto';
import { TenantsService } from './tenants.service';

@Controller('tenants')
@UseGuards(JwtAuthGuard, RolesGuard, ModuleAccessGuard)
@Roles(Role.ADMIN)
@SuperAdminOnly()
export class TenantsController {
  constructor(private readonly tenantsService: TenantsService) {}

  @Get()
  list(@CurrentUser() caller: AuthUser) {
    return this.tenantsService.listTenants(caller.homeStoreId ?? caller.storeId ?? 1, caller.role);
  }

  @Post()
  create(@Body() dto: CreateTenantDto, @CurrentUser() caller: AuthUser) {
    return this.tenantsService.createTenant(dto, caller.homeStoreId ?? caller.storeId ?? 1, caller.role);
  }

  @Put(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTenantDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.tenantsService.updateTenant(id, dto, caller.homeStoreId ?? caller.storeId ?? 1, caller.role);
  }

  @Post(':id/renew')
  renew(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RenewTenantDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.tenantsService.renewTenant(id, dto.days ?? 30, caller.homeStoreId ?? caller.storeId ?? 1, caller.role);
  }
}
