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
import { RolesGuard } from '../auth/roles.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums/role.enum';
import { UpdateUserDto } from './dto/update-user.dto';
import { CreateStaffDto, CustomRoleDto, RoleActiveDto, UpdateStaffStatusDto } from './dto/staff.dto';
import { UsersService } from './users.service';

@Controller('users')
@UseGuards(JwtAuthGuard, RolesGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @Roles(Role.ADMIN, Role.MANAGER)
  findAll(@CurrentUser() caller: AuthUser) {
    return this.usersService.findAll(caller.storeId ?? 1);
  }

  @Get('roles')
  @Roles(Role.ADMIN, Role.MANAGER)
  listRoles(@CurrentUser() caller: AuthUser) {
    return this.usersService.listRoles(caller.storeId ?? 1);
  }

  @Post('roles')
  @Roles(Role.ADMIN)
  createRole(@Body() dto: CustomRoleDto, @CurrentUser() caller: AuthUser) {
    return this.usersService.createRole(dto, caller.storeId ?? 1);
  }

  @Put('roles/:id')
  @Roles(Role.ADMIN)
  updateRole(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CustomRoleDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.usersService.updateRole(id, dto, caller.storeId ?? 1);
  }

  @Put('roles/:id/active')
  @Roles(Role.ADMIN)
  setRoleActive(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RoleActiveDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.usersService.setRoleActive(id, dto.active, caller.storeId ?? 1);
  }

  @Delete('roles/:id')
  @Roles(Role.ADMIN)
  deleteRole(@Param('id', ParseIntPipe) id: number, @CurrentUser() caller: AuthUser) {
    return this.usersService.deleteRole(id, caller.storeId ?? 1);
  }

  @Get('staff')
  @Roles(Role.ADMIN, Role.MANAGER)
  findStaff(@CurrentUser() caller: AuthUser) {
    return this.usersService.findStaff(caller.storeId ?? 1);
  }

  @Post('staff')
  @Roles(Role.ADMIN, Role.MANAGER)
  createStaff(@Body() dto: CreateStaffDto, @CurrentUser() caller: AuthUser) {
    return this.usersService.createStaff(dto, caller);
  }

  @Put(':id/status')
  @Roles(Role.ADMIN, Role.MANAGER)
  updateStaffStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateStaffStatusDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.usersService.updateStaffStatus(id, dto, caller);
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number, @CurrentUser() caller: AuthUser) {
    return this.usersService.findById(id, caller);
  }

  @Put(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateUserDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.usersService.update(id, dto, caller);
  }

  @Delete(':id')
  @Roles(Role.ADMIN)
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.usersService.remove(id);
  }
}
