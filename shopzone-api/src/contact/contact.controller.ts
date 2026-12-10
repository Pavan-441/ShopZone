import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { DEFAULT_STORE_ID, currentStoreId } from '../common/store-context';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums/role.enum';
import { PrismaService } from '../prisma/prisma.service';
import { ContactDto } from './dto/contact.dto';

@Controller('contact')
export class ContactController {
  constructor(private readonly prisma: PrismaService) {}

  @Post()
  async submit(@Body() dto: ContactDto) {
    const storeId = currentStoreId() ?? DEFAULT_STORE_ID;
    await this.prisma.contact.create({
      data: {
        storeId: BigInt(storeId),
        name: dto.name.trim(),
        email: dto.email.trim(),
        subject: dto.subject.trim(),
        message: dto.message.trim(),
      },
    });
    return { message: 'Message sent successfully' };
  }

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.MANAGER)
  findAll(@CurrentUser() caller: AuthUser) {
    return this.prisma.contact.findMany({
      where: { storeId: BigInt(caller.storeId ?? 1) },
      orderBy: { createdAt: 'desc' },
    });
  }
}
