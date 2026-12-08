import {
  Body,
  Controller,
  Delete,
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
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { AddressesService } from './addresses.service';
import { AddressDto } from './dto/address.dto';

@Controller()
@UseGuards(JwtAuthGuard)
export class AddressesController {
  constructor(private readonly addressesService: AddressesService) {}

  @Get('users/:userId/addresses')
  list(@Param('userId', ParseIntPipe) userId: number, @CurrentUser() caller: AuthUser) {
    return this.addressesService.list(userId, caller);
  }

  @Post('users/:userId/addresses')
  create(
    @Param('userId', ParseIntPipe) userId: number,
    @Body() dto: AddressDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.addressesService.create(userId, dto, caller);
  }

  @Put('addresses/:addressId')
  update(
    @Param('addressId', ParseIntPipe) addressId: number,
    @Body() dto: AddressDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.addressesService.update(addressId, dto, caller);
  }

  @Put('addresses/:addressId/default')
  setDefault(@Param('addressId', ParseIntPipe) addressId: number, @CurrentUser() caller: AuthUser) {
    return this.addressesService.setDefault(addressId, caller);
  }

  @Delete('addresses/:addressId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param('addressId', ParseIntPipe) addressId: number,
    @CurrentUser() caller: AuthUser,
  ): Promise<void> {
    await this.addressesService.remove(addressId, caller);
  }
}
