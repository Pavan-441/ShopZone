import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { Role } from '../common/enums/role.enum';
import { PrismaService } from '../prisma/prisma.service';
import { AddressDto } from './dto/address.dto';

export const MAX_ADDRESSES = 10;

@Injectable()
export class AddressesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: number, caller: AuthUser) {
    this.assertAccess(userId, caller);
    return this.prisma.address.findMany({
      where: { userId },
      orderBy: [{ defaultAddress: 'desc' }, { id: 'asc' }],
    });
  }

  async create(userId: number, dto: AddressDto, caller: AuthUser) {
    this.assertAccess(userId, caller);

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException(`User not found with id: ${userId}`);

    const existingCount = await this.prisma.address.count({ where: { userId } });
    if (existingCount >= MAX_ADDRESSES) {
      throw new BadRequestException(`You can save up to ${MAX_ADDRESSES} addresses`);
    }

    const makeDefault = existingCount === 0 || Boolean(dto.makeDefault);
    return this.prisma.$transaction(async (tx) => {
      if (makeDefault) {
        await tx.address.updateMany({
          where: { userId, defaultAddress: true },
          data: { defaultAddress: false },
        });
      }
      return tx.address.create({
        data: {
          userId,
          fullName: dto.fullName.trim(),
          phone: dto.phone.trim(),
          street: dto.street.trim(),
          city: dto.city.trim(),
          state: dto.state.trim(),
          pinCode: dto.pinCode.trim(),
          defaultAddress: makeDefault,
        },
      });
    });
  }

  async update(addressId: number, dto: AddressDto, caller: AuthUser) {
    const existing = await this.findOwned(addressId, caller);

    return this.prisma.$transaction(async (tx) => {
      const promote = Boolean(dto.makeDefault) && !existing.defaultAddress;
      if (promote) {
        await tx.address.updateMany({
          where: { userId: existing.userId, defaultAddress: true },
          data: { defaultAddress: false },
        });
      }

      return tx.address.update({
        where: { id: addressId },
        data: {
          fullName: dto.fullName.trim(),
          phone: dto.phone.trim(),
          street: dto.street.trim(),
          city: dto.city.trim(),
          state: dto.state.trim(),
          pinCode: dto.pinCode.trim(),
          ...(promote ? { defaultAddress: true } : {}),
        },
      });
    });
  }

  async setDefault(addressId: number, caller: AuthUser) {
    const existing = await this.findOwned(addressId, caller);
    if (existing.defaultAddress) return existing;

    return this.prisma.$transaction(async (tx) => {
      await tx.address.updateMany({
        where: { userId: existing.userId, defaultAddress: true },
        data: { defaultAddress: false },
      });
      return tx.address.update({
        where: { id: addressId },
        data: { defaultAddress: true },
      });
    });
  }

  async remove(addressId: number, caller: AuthUser): Promise<void> {
    const existing = await this.findOwned(addressId, caller);
    await this.prisma.$transaction(async (tx) => {
      await tx.address.delete({ where: { id: addressId } });
      if (existing.defaultAddress) {
        const next = await tx.address.findFirst({
          where: { userId: existing.userId },
          orderBy: [{ defaultAddress: 'desc' }, { id: 'asc' }],
        });
        if (next) {
          await tx.address.update({
            where: { id: next.id },
            data: { defaultAddress: true },
          });
        }
      }
    });
  }

  private async findOwned(addressId: number, caller: AuthUser) {
    const address = await this.prisma.address.findUnique({ where: { id: addressId } });
    if (!address) throw new NotFoundException(`Address not found with id: ${addressId}`);
    this.assertAccess(Number(address.userId), caller);
    return address;
  }

  private assertAccess(ownerId: number, caller: AuthUser): void {
    const isAdmin = caller.role === Role.ADMIN || caller.role === Role.MANAGER;
    if (!isAdmin && caller.id !== ownerId) {
      throw new ForbiddenException('Access denied: You can only manage your own addresses');
    }
  }
}
