import { isPlatformAdmin } from '../common/store-scope';
import { Body, Controller, Get, Param, Put, UseGuards } from '@nestjs/common';
import { DEFAULT_STORE_ID, currentStoreId } from '../common/store-context';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums/role.enum';
import { assertOperation } from '../common/role-access';
import { SettingsService, UpdateStoreSettingsDto } from './settings.service';

@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get('resolve/:slug')
  resolveBySlug(@Param('slug') slug: string) {
    return this.settingsService.resolveStoreBySlug(slug);
  }

  /** Public: only the fields a storefront and a receipt need. The full row is `GET /settings/manage`. */
  @Get()
  get() {
    const storeId = currentStoreId() ?? DEFAULT_STORE_ID;
    return this.settingsService.getPublic(storeId);
  }

  @Get('manage')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.CASHIER, Role.WAREHOUSE)
  manage(@CurrentUser() caller: AuthUser) {
    return this.settingsService.getForStaff(
      caller.storeId ?? DEFAULT_STORE_ID,
      caller.role,
    );
  }

  @Put()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.MANAGER)
  update(@Body() dto: UpdateStoreSettingsDto, @CurrentUser() caller: AuthUser) {
    assertOperation(caller, 'gstDetails.update');
    return this.settingsService.update(dto, caller.role, caller.storeId ?? 1, isPlatformAdmin(caller), caller.id);
  }
}
