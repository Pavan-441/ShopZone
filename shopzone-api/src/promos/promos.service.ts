import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { assertRecordsInStore } from '../common/store-refs';
import { r2 } from '../common/money';
import { PrismaService, StoreTransaction } from '../prisma/prisma.service';
import { CouponDto, SchemeRuleDto, ValidateCouponDto } from './dto/promos.dto';
import { LineOffer, OfferBatch, OfferLine, SaleChannel, bestOffer } from './line-offers';

@Injectable()
export class PromosService {
  constructor(private readonly prisma: PrismaService) {}

  listCoupons(storeId = 1) {
    return this.prisma.coupon.findMany({
      where: { storeId: BigInt(storeId) },
      orderBy: { id: 'desc' },
    });
  }

  async createCoupon(dto: CouponDto, storeId = 1) {
    const code = dto.code.trim().toUpperCase();
    const existing = await this.prisma.coupon.findFirst({ where: { code } });
    if (existing) throw new ConflictException(`Coupon ${code} already exists`);

    return this.prisma.coupon.create({
      data: {
        storeId: BigInt(storeId),
        code,
        type: dto.type,
        value: dto.value,
        minOrderAmount: dto.minOrderAmount ?? 0,
        maxDiscount: dto.maxDiscount ?? null,
        validFrom: dto.validFrom ? new Date(dto.validFrom) : null,
        validTo: dto.validTo ? new Date(dto.validTo) : null,
        usageLimit: dto.usageLimit ?? null,
        channel: dto.channel ?? 'ALL',
        active: dto.active ?? true,
      },
    });
  }

  async updateCoupon(id: number, dto: CouponDto, storeId = 1) {
    const existing = await this.prisma.coupon.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`Coupon not found with ID ${id}`);
    if (Number(existing.storeId ?? 1) !== storeId) {
      throw new ForbiddenException('Access denied: coupon belongs to another store');
    }

    return this.prisma.coupon.update({
      where: { id },
      data: {
        code: dto.code.trim().toUpperCase(),
        type: dto.type,
        value: dto.value,
        minOrderAmount: dto.minOrderAmount ?? 0,
        maxDiscount: dto.maxDiscount ?? null,
        // Left out means unchanged, so a form without date fields cannot wipe the dates.
        ...(dto.validFrom !== undefined ? { validFrom: dto.validFrom ? new Date(dto.validFrom) : null } : {}),
        ...(dto.validTo !== undefined ? { validTo: dto.validTo ? new Date(dto.validTo) : null } : {}),
        usageLimit: dto.usageLimit ?? null,
        channel: dto.channel ?? existing.channel,
        active: dto.active ?? existing.active,
      },
    });
  }

  async deleteCoupon(id: number, storeId = 1) {
    const existing = await this.prisma.coupon.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`Coupon not found with ID ${id}`);
    if (Number(existing.storeId ?? 1) !== storeId) {
      throw new ForbiddenException('Access denied: coupon belongs to another store');
    }
    await this.prisma.coupon.delete({ where: { id } });
    return { message: 'Coupon deleted' };
  }

  /**
   * What a coupon takes off an order. The reply names only the code and the discount: this is a public route, and limits,
   * usage and channels are the shop's business. `alreadyClaimed` is for repricing a bill that holds this coupon.
   */
  async validateCoupon(dto: ValidateCouponDto, options: { readonly alreadyClaimed?: boolean } = {}) {
    const code = dto.code.trim().toUpperCase();
    const coupon = await this.prisma.coupon.findFirst({ where: { code } });
    if (!coupon || !coupon.active) {
      throw new BadRequestException(`Coupon ${code} is invalid or inactive`);
    }

    const now = new Date();
    if (coupon.validFrom && now < coupon.validFrom) {
      throw new BadRequestException(`Coupon ${code} is not active yet`);
    }
    if (coupon.validTo && now > coupon.validTo) {
      throw new BadRequestException(`Coupon ${code} has expired`);
    }
    if (!options.alreadyClaimed && coupon.usageLimit != null && coupon.usedCount >= coupon.usageLimit) {
      throw new BadRequestException(`Coupon ${code} usage limit reached`);
    }
    if (dto.channel && coupon.channel !== 'ALL' && coupon.channel !== dto.channel) {
      throw new BadRequestException(`Coupon ${code} is not valid for ${dto.channel}`);
    }
    if (dto.orderAmount < coupon.minOrderAmount) {
      throw new BadRequestException(`Minimum order of ₹${coupon.minOrderAmount} required for ${code}`);
    }

    let discount =
      coupon.type === 'PERCENT'
        ? Math.round(dto.orderAmount * (coupon.value / 100) * 100) / 100
        : coupon.value;
    if (coupon.maxDiscount != null) {
      discount = Math.min(discount, coupon.maxDiscount);
    }
    discount = Math.min(discount, dto.orderAmount);

    return { valid: true, coupon: { code: coupon.code }, discountAmount: r2(discount) };
  }

  /**
   * Counts one use of a coupon inside the sale's transaction. The limit is checked by the same update that raises the
   * count, so two sales at the same moment cannot both take the last use.
   */
  async claimCoupon(tx: StoreTransaction, code: string): Promise<void> {
    const coupon = await tx.coupon.findFirst({ where: { code }, select: { id: true, usageLimit: true } });
    if (!coupon) throw new BadRequestException(`Coupon ${code} is invalid or inactive`);
    const { count } = await tx.coupon.updateMany({
      where: { id: coupon.id, ...(coupon.usageLimit !== null ? { usedCount: { lt: coupon.usageLimit } } : {}) },
      data: { usedCount: { increment: 1 } },
    });
    if (count !== 1) throw new ConflictException(`Coupon ${code} usage limit reached`);
  }

  /** Gives a use back when the sale that took it is cancelled or repriced without it. */
  async releaseCoupon(tx: StoreTransaction, code: string): Promise<void> {
    await tx.coupon.updateMany({ where: { code, usedCount: { gt: 0 } }, data: { usedCount: { decrement: 1 } } });
  }

  /**
   * The best scheme or clearance price for each line (see `line-offers.ts`), used by the online quote, online orders and
   * POS bills alike, so an advertised price is the price charged.
   */
  async lineOffers(lines: readonly Omit<OfferLine, 'batches'>[], channel: SaleChannel): Promise<LineOffer[]> {
    const productIds = [...new Set(lines.map((l) => BigInt(l.productId)))];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const [schemes, batches] = await Promise.all([
      this.prisma.schemeRule.findMany({ where: { active: true } }),
      this.prisma.productBatch.findMany({
        where: {
          productId: { in: productIds },
          status: 'ACTIVE',
          availableQty: { gt: 0 },
          OR: [{ expiryDate: null }, { expiryDate: { gt: today } }],
        },
        select: {
          id: true,
          productId: true,
          expiryDate: true,
          availableQty: true,
          sellingPrice: true,
          isClearance: true,
          clearanceDiscountPct: true,
        },
        orderBy: { id: 'asc' },
      }),
    ]);
    const rules = schemes.map((s) => ({ ...s, productId: s.productId === null ? null : Number(s.productId) }));
    // Same order as stock allocation: first expiry first, batches without a date last.
    const never = Number.MAX_SAFE_INTEGER;
    const ordered = [...batches].sort(
      (a, b) => (a.expiryDate?.getTime() ?? never) - (b.expiryDate?.getTime() ?? never),
    );
    const now = new Date();
    const usedByProduct = new Map<number, number>();
    return lines.map((line) => {
      const skip = usedByProduct.get(line.productId) ?? 0;
      usedByProduct.set(line.productId, skip + line.quantity);
      const pool = ordered.filter((b) => Number(b.productId) === line.productId);
      return bestOffer({ ...line, batches: skipUnits(pool, skip) }, rules, channel, now);
    });
  }

  listSchemes(storeId = 1) {
    return this.prisma.schemeRule.findMany({
      where: { storeId: BigInt(storeId) },
      include: { product: { select: { id: true, name: true, sku: true } } },
      orderBy: { id: 'desc' },
    });
  }

  async createScheme(dto: SchemeRuleDto, storeId = 1) {
    if (dto.productId) {
      await assertRecordsInStore('Product', [dto.productId], (ids) => this.prisma.product.count({ where: { id: { in: ids } } }));
    }
    return this.prisma.schemeRule.create({
      data: {
        storeId: BigInt(storeId),
        name: dto.name.trim(),
        productId: dto.productId ? BigInt(dto.productId) : null,
        category: dto.category?.trim() || null,
        ruleType: dto.ruleType,
        minQty: dto.minQty,
        freeQty: dto.freeQty ?? 0,
        discountPct: dto.discountPct ?? 0,
        channel: dto.channel ?? 'ALL',
        active: dto.active ?? true,
      },
      include: { product: { select: { id: true, name: true, sku: true } } },
    });
  }

  async deleteScheme(id: number, storeId = 1) {
    const existing = await this.prisma.schemeRule.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`Scheme not found with ID ${id}`);
    if (Number(existing.storeId ?? 1) !== storeId) {
      throw new ForbiddenException('Access denied: scheme belongs to another store');
    }
    await this.prisma.schemeRule.delete({ where: { id } });
    return { message: 'Scheme deleted' };
  }
}

/** The batches left after an earlier line of the same product has taken its units. */
function skipUnits<T extends OfferBatch>(batches: readonly T[], units: number): T[] {
  let left = units;
  return batches.flatMap((batch) => {
    const used = Math.min(left, batch.availableQty);
    left -= used;
    return batch.availableQty > used ? [{ ...batch, availableQty: batch.availableQty - used }] : [];
  });
}
