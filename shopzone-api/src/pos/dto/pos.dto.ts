import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

import { POS_PAYMENT_METHODS, REFUND_METHODS, type PosPaymentMethod } from '../pos-money';

export class OpenShiftDto {
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  openingCash!: number;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}

export class CloseShiftDto {
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  actualCash!: number;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}

export class PosBillItemInputDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  productId!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  qty!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  unitPrice?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  discountAmount?: number;

  @IsOptional()
  @IsIn(['BASE', 'SECONDARY'])
  unitMode?: 'BASE' | 'SECONDARY';
}

export class PosPaymentInputDto {
  @IsIn(POS_PAYMENT_METHODS, { message: 'Payment method must be CASH, UPI, CARD or KHATA_CREDIT' })
  method!: PosPaymentMethod;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount!: number;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  referenceNo?: string;
}

export class CreatePosBillDto {
  @IsOptional()
  @IsBoolean()
  hold?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  customerId?: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  customerName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  customerPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(15)
  buyerGstin?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2)
  placeOfSupplyStateCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  couponCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PosBillItemInputDto)
  items!: PosBillItemInputDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PosPaymentInputDto)
  payments?: PosPaymentInputDto[];
}

export class VoidPosBillDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

/**
 * What the Customers screen may ask for. There is no store here on purpose: it always comes from the signed-in user.
 * Nor can the caller choose how many customers a page holds.
 */
export class ListPosCustomersDto {
  /** Looked for in the shop name, name, phone, email and GSTIN; empty lists everyone. */
  @IsString()
  @MaxLength(255)
  q: string = '';

  /** Counted from 1. The upper limit is far past any real list; it refuses a page the database could not count to. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100_000)
  page: number = 1;
}

export class CreatePosCustomerDto {
  @IsString()
  @MaxLength(50)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  businessName?: string;

  @IsString()
  @MaxLength(20)
  phone!: string;

  /** Cannot be changed here for a customer who signs in with a password. */
  @IsOptional()
  @IsEmail({}, { message: 'Email must be a valid email address' })
  @MaxLength(255)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(15)
  gstin?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2)
  stateCode?: string;

  @IsOptional()
  @IsBoolean()
  isWholesale?: boolean;
}

export class ExchangeReturnLineDto {
  @Type(() => Number)
  @IsInt()
  productId!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  qty!: number;
}

export class ExchangePosBillDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ExchangeReturnLineDto)
  returnItems!: ExchangeReturnLineDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PosBillItemInputDto)
  newItems?: PosBillItemInputDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PosPaymentInputDto)
  payments?: PosPaymentInputDto[];

  /** How money owed back to the customer is given. Whatever this bill still has on khata is reduced first. Default CASH. */
  @IsOptional()
  @IsIn(REFUND_METHODS, { message: 'refundMethod must be CASH, UPI, CARD or KHATA_CREDIT' })
  refundMethod?: PosPaymentMethod;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}
