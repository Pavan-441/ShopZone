import { Body, Controller, Get, Headers, Put, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums/role.enum';
import { SettingsService, UpdateStoreSettingsDto } from './settings.service';

@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get()
  get(@Headers('x-store-id') storeHeader?: string) {
    const storeId = storeHeader && Number(storeHeader) > 0 ? Number(storeHeader) : 1;
    return this.settingsService.get(storeId);
  }

  @Put()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.MANAGER)
  update(@Body() dto: UpdateStoreSettingsDto, @CurrentUser() caller: AuthUser) {
    return this.settingsService.update(dto, caller.role, caller.storeId ?? 1);
  }
}
