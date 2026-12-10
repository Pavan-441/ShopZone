import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { assertRecordsInStore } from '../common/store-refs';
import { PrismaService } from '../prisma/prisma.service';
import { CouponDto, SchemeRuleDto, ValidateCouponDto } from './dto/promos.dto';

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

  async updateCoupon(id: number, dto: CouponDto) {
    const existing = await this.prisma.coupon.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`Coupon not found with ID ${id}`);

    return this.prisma.coupon.update({
      where: { id },
      data: {
        code: dto.code.trim().toUpperCase(),
        type: dto.type,
        value: dto.value,
        minOrderAmount: dto.minOrderAmount ?? 0,
        maxDiscount: dto.maxDiscount ?? null,
        usageLimit: dto.usageLimit ?? null,
        channel: dto.channel ?? existing.channel,
        active: dto.active ?? existing.active,
      },
    });
  }

  async deleteCoupon(id: number) {
    await this.prisma.coupon.delete({ where: { id } });
    return { message: 'Coupon deleted' };
  }

  async validateCoupon(dto: ValidateCouponDto) {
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
    if (coupon.usageLimit != null && coupon.usedCount >= coupon.usageLimit) {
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

    return { valid: true, coupon, discountAmount: Math.round(discount * 100) / 100 };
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

  async deleteScheme(id: number) {
    await this.prisma.schemeRule.delete({ where: { id } });
    return { message: 'Scheme deleted' };
  }
}
