import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class CouponDto {
  @IsString()
  @IsNotEmpty({ message: 'Coupon code is required' })
  @MaxLength(40)
  code!: string;

  @IsString()
  @IsIn(['PERCENT', 'FLAT'])
  type!: 'PERCENT' | 'FLAT';

  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  value!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  minOrderAmount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  maxDiscount?: number;

  @IsOptional()
  @IsDateString()
  validFrom?: string;

  @IsOptional()
  @IsDateString()
  validTo?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  usageLimit?: number;

  @IsOptional()
  @IsString()
  @IsIn(['ALL', 'B2C', 'POS', 'B2B'])
  channel?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class ValidateCouponDto {
  @IsString()
  @IsNotEmpty()
  code!: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  orderAmount!: number;

  @IsOptional()
  @IsString()
  channel?: string;
}

export class SchemeRuleDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  productId?: number;

  @IsOptional()
  @IsString()
  category?: string;

  @IsString()
  @IsIn(['QTY_SLAB_DISCOUNT', 'BUY_X_GET_Y'])
  ruleType!: 'QTY_SLAB_DISCOUNT' | 'BUY_X_GET_Y';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  minQty!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  freeQty?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  discountPct?: number;

  @IsOptional()
  @IsString()
  @IsIn(['ALL', 'B2C', 'POS', 'B2B'])
  channel?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
