import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { Role } from '../common/enums/role.enum';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateUserDto } from './dto/update-user.dto';

const SAFE_USER_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  active: true,
};

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  findAll() {
    return this.prisma.user.findMany({
      where: { active: true },
      select: SAFE_USER_SELECT,
      orderBy: { id: 'asc' },
    });
  }

  async findById(id: number, caller: AuthUser) {
    this.assertOwnerOrAdmin(id, caller);
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: SAFE_USER_SELECT,
    });
    if (!user) throw new NotFoundException(`User not found with ID ${id}`);
    return user;
  }

  async update(id: number, dto: UpdateUserDto, caller: AuthUser) {
    this.assertOwnerOrAdmin(id, caller);
    const existing = await this.prisma.user.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`User not found with ID ${id}`);

    const email = dto.email.trim().toLowerCase();
    const conflict = await this.prisma.user.findUnique({ where: { email } });
    if (conflict && Number(conflict.id) !== id) {
      throw new ConflictException('Email already in use by another account');
    }

    const data: { name: string; email: string; password?: string } = {
      name: dto.name.trim(),
      email,
    };
    if (dto.password && dto.password.length > 0) {
      data.password = await bcrypt.hash(dto.password, 10);
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data,
      select: SAFE_USER_SELECT,
    });
    return { message: 'Updated successfully', user: updated };
  }

  async remove(id: number) {
    const existing = await this.prisma.user.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`User not found with ID ${id}`);

    await this.prisma.user.update({
      where: { id },
      data: { active: false },
    });
    return { message: 'Deleted Successfully' };
  }

  private assertOwnerOrAdmin(targetUserId: number, caller: AuthUser): void {
    const isAdmin = caller.role === Role.ADMIN || caller.role === Role.MANAGER;
    if (!isAdmin && caller.id !== targetUserId) {
      throw new ForbiddenException('Access denied: You can only access your own account');
    }
  }
}
