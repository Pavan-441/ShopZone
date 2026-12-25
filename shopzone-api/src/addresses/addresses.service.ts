import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { Role } from '../common/enums/role.enum';
import { requireStoreId } from '../common/store-context';
import { PrismaService, StoreTransaction } from '../prisma/prisma.service';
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

    return this.prisma.$transaction(async (tx) => {
      await this.lockUser(tx, userId);
      const saved = await tx.address.findMany({
        where: { userId },
        select: { id: true, defaultAddress: true },
      });
      if (saved.length >= MAX_ADDRESSES) {
        throw new BadRequestException(`You can save up to ${MAX_ADDRESSES} addresses`);
      }

      const makeDefault = saved.length === 0 || Boolean(dto.makeDefault);
      const oldDefaults = saved.filter((address) => address.defaultAddress).map((address) => address.id);
      // By id and only if there is one: an UPDATE that matches nothing locks the end of the table, where the new
      // addresses of all customers go, so two first addresses saved at the same moment would deadlock.
      if (makeDefault && oldDefaults.length > 0) {
        await tx.address.updateMany({
          where: { id: { in: oldDefaults } },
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

  /** Locks the customer's row until the transaction ends, so two addresses they save at once are handled one by one. */
  private async lockUser(tx: StoreTransaction, userId: number): Promise<void> {
    const storeId = requireStoreId('address');
    // Raw SQL is not rewritten by the scoped client, so the store filter is written out here.
    const rows = await tx.$queryRaw<Array<{ id: bigint }>>`
      SELECT id FROM user WHERE id = ${userId} AND store_id = ${storeId} FOR UPDATE`;
    if (rows.length === 0) throw new NotFoundException(`User not found with id: ${userId}`);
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
