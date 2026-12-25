import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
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
import { SuperAdminOnly } from '../common/decorators/require-module.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums/role.enum';
import {
  CreateTenantDto,
  DeclineRenewalDto,
  RenewTenantDto,
  TestEmailDto,
  SelfServeRenewDto,
  UpdatePlanPricesDto,
  UpdateTenantDto,
} from './dto/tenants.dto';
import { TenantsService } from './tenants.service';

@Controller('tenants')
@UseGuards(JwtAuthGuard, RolesGuard, ModuleAccessGuard)
@Roles(Role.ADMIN)
export class TenantsController {
  constructor(private readonly tenantsService: TenantsService) {}

  @Get('plans')
  getPlanPrices() {
    return this.tenantsService.getPlanPrices();
  }

  @Put('plan-prices')
  @SuperAdminOnly()
  updatePlanPrices(
    @Body() dto: UpdatePlanPricesDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.tenantsService.updatePlanPrices(dto, caller);
  }

  @Post('my/renew')
  requestRenewal(
    @Body() dto: SelfServeRenewDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.tenantsService.requestRenewal(
      caller.homeStoreId ?? caller.storeId ?? 1,
      caller,
      dto,
    );
  }

  @Get('my/renewal')
  myRenewal(@CurrentUser() caller: AuthUser) {
    return this.tenantsService.latestRenewalRequest(
      caller.homeStoreId ?? caller.storeId ?? 1,
    );
  }

  @Post('renewal-requests/:id/accept')
  @HttpCode(HttpStatus.OK)
  @SuperAdminOnly()
  acceptRenewal(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.tenantsService.acceptRenewal(id, caller);
  }

  @Post('renewal-requests/:id/decline')
  @HttpCode(HttpStatus.OK)
  @SuperAdminOnly()
  declineRenewal(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: DeclineRenewalDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.tenantsService.declineRenewal(id, dto.reason, caller);
  }

  @Get()
  @SuperAdminOnly()
  list(@CurrentUser() caller: AuthUser) {
    return this.tenantsService.listTenants(caller);
  }

  @Post()
  @SuperAdminOnly()
  create(@Body() dto: CreateTenantDto, @CurrentUser() caller: AuthUser) {
    return this.tenantsService.createTenant(dto, caller);
  }

  @Put(':id')
  @SuperAdminOnly()
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTenantDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.tenantsService.updateTenant(id, dto, caller);
  }

  @Post(':id/renew')
  @SuperAdminOnly()
  renew(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RenewTenantDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.tenantsService.renewTenant(id, dto.days ?? 30, caller);
  }

  @Post(':id/test-email')
  @HttpCode(HttpStatus.OK)
  @SuperAdminOnly()
  testEmail(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: TestEmailDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.tenantsService.sendTestEmail(id, dto.to, caller);
  }
}
