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
import { CreateStaffDto, CustomRoleDto, STAFF_ROLES, UpdateStaffStatusDto } from './dto/staff.dto';

const SAFE_USER_SELECT = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  active: true,
  customRoleId: true,
  customRole: { select: { id: true, name: true, permissionsJson: true } },
};

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(storeId = 1) {
    return this.prisma.user.findMany({
      where: { active: true, storeId: BigInt(storeId) },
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

  async listRoles(storeId = 1) {
    const roles = await this.prisma.customRole.findMany({
      where: { storeId: BigInt(storeId) },
      include: { _count: { select: { users: true } } },
      orderBy: { name: 'asc' },
    });
    return roles.map((r) => ({
      id: Number(r.id),
      storeId: Number(r.storeId),
      name: r.name,
      description: r.description,
      permissions: JSON.parse(r.permissionsJson || '{}'),
      userCount: r._count.users,
      createdAt: r.createdAt,
    }));
  }

  async createRole(dto: CustomRoleDto, storeId = 1) {
    const name = dto.name.trim();
    const existing = await this.prisma.customRole.findFirst({
      where: { storeId: BigInt(storeId), name },
    });
    if (existing) {
      throw new ConflictException(`Role "${name}" already exists in this store`);
    }
    const created = await this.prisma.customRole.create({
      data: {
        storeId: BigInt(storeId),
        name,
        description: dto.description?.trim() || null,
        permissionsJson: JSON.stringify(dto.permissions ?? {}),
      },
    });
    return {
      id: Number(created.id),
      storeId: Number(created.storeId),
      name: created.name,
      description: created.description,
      permissions: JSON.parse(created.permissionsJson || '{}'),
      userCount: 0,
      createdAt: created.createdAt,
    };
  }

  async updateRole(id: number, dto: CustomRoleDto, storeId = 1) {
    const existing = await this.prisma.customRole.findFirst({
      where: { id: BigInt(id), storeId: BigInt(storeId) },
    });
    if (!existing) throw new NotFoundException(`Custom role #${id} not found`);

    const name = dto.name.trim();
    if (name !== existing.name) {
      const conflict = await this.prisma.customRole.findFirst({
        where: { storeId: BigInt(storeId), name, id: { not: existing.id } },
      });
      if (conflict) throw new ConflictException(`Role "${name}" already exists in this store`);
    }

    const updated = await this.prisma.customRole.update({
      where: { id: existing.id },
      data: {
        name,
        description: dto.description?.trim() || null,
        permissionsJson: JSON.stringify(dto.permissions ?? {}),
      },
    });
    return {
      id: Number(updated.id),
      storeId: Number(updated.storeId),
      name: updated.name,
      description: updated.description,
      permissions: JSON.parse(updated.permissionsJson || '{}'),
      createdAt: updated.createdAt,
    };
  }

  async deleteRole(id: number, storeId = 1) {
    const existing = await this.prisma.customRole.findFirst({
      where: { id: BigInt(id), storeId: BigInt(storeId) },
    });
    if (!existing) throw new NotFoundException(`Custom role #${id} not found`);
    await this.prisma.customRole.delete({ where: { id: existing.id } });
    return { message: `Role "${existing.name}" deleted` };
  }

  findStaff(storeId = 1) {
    return this.prisma.user.findMany({
      where: { storeId: BigInt(storeId), role: { in: [...STAFF_ROLES] } },
      select: SAFE_USER_SELECT,
      orderBy: { id: 'asc' },
    });
  }

  async createStaff(dto: CreateStaffDto, caller: AuthUser) {
    if (dto.role === Role.ADMIN && caller.role !== Role.ADMIN) {
      throw new ForbiddenException('Only ADMIN can create ADMIN accounts');
    }

    const email = dto.email.trim().toLowerCase();
    const conflict = await this.prisma.user.findUnique({ where: { email } });
    if (conflict) {
      throw new ConflictException('Email already in use by another account');
    }

    const storeId = caller.storeId ?? 1;
    let resolvedCustomRoleId: bigint | null = null;
    if (dto.customRoleId) {
      const cr = await this.prisma.customRole.findFirst({
        where: { id: BigInt(dto.customRoleId), storeId: BigInt(storeId) },
      });
      if (!cr) throw new NotFoundException(`Custom role #${dto.customRoleId} not found in this store`);
      resolvedCustomRoleId = cr.id;
    }

    const password = await bcrypt.hash(dto.password, 10);
    return this.prisma.user.create({
      data: {
        storeId: BigInt(storeId),
        name: dto.name.trim(),
        email,
        password,
        phone: dto.phone?.trim() || null,
        role: dto.role,
        customRoleId: resolvedCustomRoleId,
        active: true,
      },
      select: SAFE_USER_SELECT,
    });
  }

  async updateStaffStatus(id: number, dto: UpdateStaffStatusDto, caller: AuthUser) {
    const existing = await this.prisma.user.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`User not found with ID ${id}`);
    const storeId = caller.storeId ?? 1;
    if (Number(existing.storeId ?? 1) !== storeId) {
      throw new ForbiddenException('Access denied: staff member belongs to another store');
    }

    if (
      (dto.role === Role.ADMIN || existing.role === Role.ADMIN) &&
      caller.role !== Role.ADMIN
    ) {
      throw new ForbiddenException('Only ADMIN can modify or assign ADMIN accounts');
    }

    const data: { active?: boolean; role?: string; customRoleId?: bigint | null } = {};
    if (dto.active !== undefined) data.active = dto.active;
    if (dto.role !== undefined) data.role = dto.role;
    if (dto.customRoleId !== undefined) {
      if (dto.customRoleId === null) {
        data.customRoleId = null;
      } else {
        const cr = await this.prisma.customRole.findFirst({
          where: { id: BigInt(dto.customRoleId), storeId: BigInt(storeId) },
        });
        if (!cr) throw new NotFoundException(`Custom role #${dto.customRoleId} not found in this store`);
        data.customRoleId = cr.id;
      }
    }

    return this.prisma.user.update({
      where: { id },
      data,
      select: SAFE_USER_SELECT,
    });
  }

  private assertOwnerOrAdmin(targetUserId: number, caller: AuthUser): void {
    const isAdmin = caller.role === Role.ADMIN || caller.role === Role.MANAGER;
    if (!isAdmin && caller.id !== targetUserId) {
      throw new ForbiddenException('Access denied: You can only access your own account');
    }
  }
}
