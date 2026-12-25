import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { Role } from '../common/enums/role.enum';
import { PrismaService } from '../prisma/prisma.service';
import { field, parseJson, readCustomRole } from '../settings/module-flags';
import { isRoleOperation } from '../settings/role-operations';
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

interface RoleRow {
  id: bigint;
  storeId: bigint;
  name: string;
  description: string | null;
  permissionsJson: string;
  active: boolean;
  createdAt: Date;
  _count: { users: number };
}

/** A role as the owner sees it: what was saved for it, also while it is switched off. */
const toRoleView = (role: RoleRow) => ({
  id: Number(role.id),
  storeId: Number(role.storeId),
  name: role.name,
  description: role.description,
  active: role.active,
  permissions: readCustomRole(parseJson(role.permissionsJson)),
  userCount: role._count.users,
  createdAt: role.createdAt,
});

/**
 * The permissions to store. A request without `operations` (a page opened before they existed) must not widen the role,
 * so the operations already `saved` are kept.
 */
function rolePermissionsJson(submitted: CustomRoleDto['permissions'], saved?: string): string {
  const requested: unknown = field(submitted, 'operations');
  if (requested !== undefined && !(Array.isArray(requested) && requested.every(isRoleOperation))) {
    throw new BadRequestException('The role has an unknown permission. Reload the page and try again.');
  }
  const operations = requested ?? field(parseJson(saved), 'operations');
  return JSON.stringify(readCustomRole({ ...submitted, operations }));
}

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
    this.assertCanEdit(existing.role, id, caller);

    const newPassword = dto.password || undefined;
    if (newPassword && caller.id === id && existing.password) {
      const known = dto.currentPassword
        ? await bcrypt.compare(dto.currentPassword, existing.password)
        : false;
      if (!known) throw new BadRequestException('Your current password is not correct');
    }

    const email = dto.email.trim().toLowerCase();
    const conflict = await this.prisma.user.findFirst({ where: { email } });
    if (conflict && Number(conflict.id) !== id) {
      throw new ConflictException('Email already in use by another account');
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        name: dto.name.trim(),
        email,
        // Raising the token version signs the account out everywhere (see JwtStrategy).
        ...(newPassword
          ? { password: await bcrypt.hash(newPassword, 10), tokenVersion: { increment: 1 } }
          : {}),
      },
      select: SAFE_USER_SELECT,
    });
    return { message: 'Updated successfully', user: updated, signInAgain: Boolean(newPassword) };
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
    return roles.map(toRoleView);
  }

  async createRole(dto: CustomRoleDto, storeId = 1) {
    const name = dto.name.trim();
    await this.assertRoleNameFree(name, storeId);
    const created = await this.prisma.customRole.create({
      data: {
        storeId: BigInt(storeId),
        name,
        description: dto.description?.trim() || null,
        permissionsJson: rolePermissionsJson(dto.permissions),
      },
      include: { _count: { select: { users: true } } },
    });
    return toRoleView(created);
  }

  async updateRole(id: number, dto: CustomRoleDto, storeId = 1) {
    const existing = await this.findRole(id, storeId);
    const name = dto.name.trim();
    if (name !== existing.name) await this.assertRoleNameFree(name, storeId, existing.id);
    const updated = await this.prisma.customRole.update({
      where: { id: existing.id },
      data: {
        name,
        description: dto.description?.trim() || null,
        permissionsJson: rolePermissionsJson(dto.permissions, existing.permissionsJson),
      },
      include: { _count: { select: { users: true } } },
    });
    return toRoleView(updated);
  }

  /** Switches a role on or off. While it is off, the people who have it can open nothing. */
  async setRoleActive(id: number, active: boolean, storeId = 1) {
    const existing = await this.findRole(id, storeId);
    const updated = await this.prisma.customRole.update({
      where: { id: existing.id },
      data: { active },
      include: { _count: { select: { users: true } } },
    });
    return toRoleView(updated);
  }

  /** A role in use is never deleted: its people would silently get everything their standard role allows. */
  async deleteRole(id: number, storeId = 1) {
    const existing = await this.findRole(id, storeId);
    const users = await this.prisma.user.count({ where: { customRoleId: existing.id } });
    if (users > 0) {
      throw new ConflictException(
        `Role "${existing.name}" is given to ${users} staff ${users === 1 ? 'account' : 'accounts'} (disabled ones count too). Give them another role first.`,
      );
    }
    await this.prisma.customRole.delete({ where: { id: existing.id } });
    return { message: `Role "${existing.name}" deleted` };
  }

  private async findRole(id: number, storeId: number) {
    const role = await this.prisma.customRole.findFirst({
      where: { id: BigInt(id), storeId: BigInt(storeId) },
    });
    if (!role) throw new NotFoundException(`Custom role #${id} not found in this store`);
    return role;
  }

  private async assertRoleNameFree(name: string, storeId: number, exceptId?: bigint) {
    const taken = await this.prisma.customRole.findFirst({
      where: { storeId: BigInt(storeId), name, ...(exceptId ? { id: { not: exceptId } } : {}) },
    });
    if (taken) throw new ConflictException(`Role "${name}" already exists in this store`);
  }

  /** The role to give a staff member. A switched-off role would lock them out, so it cannot be given. */
  private async assignableRoleId(id: number, storeId: number): Promise<bigint> {
    const role = await this.findRole(id, storeId);
    if (!role.active) throw new ConflictException(`Role "${role.name}" is switched off. Switch it on first.`);
    return role.id;
  }

  async findStaff(storeId = 1) {
    const rows = await this.prisma.user.findMany({
      where: { storeId: BigInt(storeId), role: { in: [...STAFF_ROLES] } },
      select: { ...SAFE_USER_SELECT, passcodeHash: true },
      orderBy: { id: 'asc' },
    });
    return rows.map(({ passcodeHash, ...u }) => ({
      ...u,
      hasPasscode: Boolean(passcodeHash),
    }));
  }

  private async assertPasscodeAvailable(storeId: number, passcode: string, excludeUserId?: bigint): Promise<void> {
    const candidates = await this.prisma.user.findMany({
      where: {
        storeId: BigInt(storeId),
        active: true,
        passcodeHash: { not: null },
        ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
      },
      select: { id: true, passcodeHash: true },
    });
    for (const c of candidates) {
      if (c.passcodeHash && (await bcrypt.compare(passcode, c.passcodeHash))) {
        throw new ConflictException('This passcode is already assigned to another staff member in your store');
      }
    }
  }

  /**
   * A custom role limits what a person can do, so they must not get around it: only the owner gives or removes custom
   * roles, and someone who has one cannot create or change staff accounts (a new account, or a colleague's PIN, would
   * let them sign in without the limit).
   */
  private assertMayManageStaff(caller: AuthUser, customRoleId: number | null | undefined): void {
    if (caller.role === Role.ADMIN) return;
    if (caller.customRolePermissions) {
      throw new ForbiddenException('Your role does not allow managing staff accounts');
    }
    if (customRoleId !== undefined && customRoleId !== null) {
      throw new ForbiddenException('Only an ADMIN can give someone a custom role');
    }
  }

  async createStaff(dto: CreateStaffDto, caller: AuthUser) {
    this.assertMayManageStaff(caller, dto.customRoleId);
    if (dto.role === String(Role.ADMIN) && caller.role !== Role.ADMIN) {
      throw new ForbiddenException('Only ADMIN can create ADMIN accounts');
    }

    const email = dto.email?.trim().toLowerCase() || null;
    const rawPassword = dto.password?.trim() || null;
    const rawPasscode = dto.passcode?.trim() || null;

    if (!rawPasscode && (!email || !rawPassword)) {
      throw new BadRequestException('Provide a 4-8 digit passcode, or email and password');
    }

    if (email) {
      const conflict = await this.prisma.user.findFirst({ where: { email } });
      if (conflict) {
        throw new ConflictException('Email already in use by another account');
      }
    }

    const storeId = caller.storeId ?? 1;
    if (rawPasscode) {
      await this.assertPasscodeAvailable(storeId, rawPasscode);
    }

    let resolvedCustomRoleId: bigint | null = null;
    if (dto.customRoleId) {
      resolvedCustomRoleId = await this.assignableRoleId(dto.customRoleId, storeId);
    }

    const password = rawPassword ? await bcrypt.hash(rawPassword, 10) : null;
    const passcodeHash = rawPasscode ? await bcrypt.hash(rawPasscode, 10) : null;

    const created = await this.prisma.user.create({
      data: {
        storeId: BigInt(storeId),
        name: dto.name.trim(),
        email,
        password,
        passcodeHash,
        phone: dto.phone?.trim() || null,
        role: dto.role,
        customRoleId: resolvedCustomRoleId,
        active: true,
      },
      select: { ...SAFE_USER_SELECT, passcodeHash: true },
    });
    const { passcodeHash: _ph, ...safe } = created;
    return { ...safe, hasPasscode: Boolean(_ph) };
  }

  async updateStaffStatus(id: number, dto: UpdateStaffStatusDto, caller: AuthUser) {
    this.assertMayManageStaff(caller, dto.customRoleId);
    const existing = await this.prisma.user.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`User not found with ID ${id}`);
    const storeId = caller.storeId ?? 1;
    if (Number(existing.storeId ?? 1) !== storeId) {
      throw new ForbiddenException('Access denied: staff member belongs to another store');
    }

    if (
      (dto.role === String(Role.ADMIN) || existing.role === String(Role.ADMIN)) &&
      caller.role !== Role.ADMIN
    ) {
      throw new ForbiddenException('Only ADMIN can modify or assign ADMIN accounts');
    }

    const data: {
      active?: boolean;
      role?: string;
      customRoleId?: bigint | null;
      passcodeHash?: string;
      tokenVersion?: { increment: number };
    } = {};
    if (dto.active !== undefined) data.active = dto.active;
    if (dto.role !== undefined) data.role = dto.role;
    if (dto.passcode !== undefined) {
      const trimmed = dto.passcode.trim();
      await this.assertPasscodeAvailable(storeId, trimmed, existing.id);
      data.passcodeHash = await bcrypt.hash(trimmed, 10);
      data.tokenVersion = { increment: 1 };
    }
    if (dto.customRoleId !== undefined) {
      if (caller.role !== Role.ADMIN) throw new ForbiddenException('Only an ADMIN can change a custom role');
      data.customRoleId =
        dto.customRoleId === null ? null : await this.assignableRoleId(dto.customRoleId, storeId);
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data,
      select: { ...SAFE_USER_SELECT, passcodeHash: true },
    });
    const { passcodeHash: _ph, ...safe } = updated;
    return { ...safe, hasPasscode: Boolean(_ph) };
  }

  /**
   * Who may change whose name, email and password. Everyone: their own. An ADMIN: anyone in the store. A MANAGER: only
   * customers, cashiers and warehouse staff, never an ADMIN or another MANAGER, because whoever sets the email or
   * password of an account can sign in as it.
   */
  private assertCanEdit(targetRole: string, targetId: number, caller: AuthUser): void {
    if (caller.id === targetId || caller.role === Role.ADMIN) return;
    const editable: string[] = [Role.CUSTOMER, Role.B2B_BUYER, Role.CASHIER, Role.WAREHOUSE];
    if (caller.role === Role.MANAGER && !caller.customRolePermissions && editable.includes(targetRole)) return;
    throw new ForbiddenException('Only an ADMIN can edit this account');
  }

  private assertOwnerOrAdmin(targetUserId: number, caller: AuthUser): void {
    const isAdmin = caller.role === Role.ADMIN || caller.role === Role.MANAGER;
    if (!isAdmin && caller.id !== targetUserId) {
      throw new ForbiddenException('Access denied: You can only access your own account');
    }
  }
}
