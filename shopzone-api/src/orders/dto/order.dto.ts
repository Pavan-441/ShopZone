import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, MinLength, ValidateNested } from 'class-validator';

export const ORDER_STATUS_VALUES = ['PENDING', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED'] as const;
export type OrderStatusType = (typeof ORDER_STATUS_VALUES)[number];

export class PaymentDetailsDto {
  @IsOptional()
  @IsString()
  gateway?: string;

  @IsOptional()
  @IsString()
  razorpayOrderId?: string;

  @IsOptional()
  @IsString()
  razorpayPaymentId?: string;

  @IsOptional()
  @IsString()
  razorpaySignature?: string;
}

export class CreateOrderDto {
  @Type(() => Number)
  @IsInt({ message: 'User ID is required' })
  userId!: number;

  @IsString()
  @IsNotEmpty({ message: 'Shipping address is required' })
  @MinLength(5, { message: 'Shipping address must be at least 5 characters' })
  shippingAddress!: string;

  @IsString()
  @IsNotEmpty({ message: 'Valid contact phone number is required (at least 10 digits)' })
  contactPhone!: string;

  @IsString()
  @IsNotEmpty({ message: 'Payment method is required' })
  paymentMethod!: string;

  @IsOptional()
  @IsString()
  paymentId?: string;

  @IsOptional()
  @IsString()
  razorpayOrderId?: string;

  @IsOptional()
  @IsString()
  razorpayPaymentId?: string;

  @IsOptional()
  @IsString()
  razorpaySignature?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => PaymentDetailsDto)
  paymentDetails?: PaymentDetailsDto;

  @IsOptional()
  @IsString()
  couponCode?: string;

  @IsOptional()
  @IsString()
  buyerGstin?: string;

  @IsOptional()
  @IsString()
  placeOfSupplyStateCode?: string;
}

export class UpdateOrderStatusDto {
  @IsString()
  @IsIn(ORDER_STATUS_VALUES, { message: 'Invalid order status' })
  status!: OrderStatusType;
}

export class CancelOrderDto {
  @IsOptional()
  @IsString()
  reason?: string;
}

export class CreatePaymentOrderDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  userId?: number;

  @Type(() => Number)
  @IsNumber()
  amount!: number;

  @IsOptional()
  @IsString()
  currency?: string;
}

export class VerifyPaymentDto {
  @IsOptional()
  @IsString()
  razorpayOrderId?: string;

  @IsOptional()
  @IsString()
  razorpayPaymentId?: string;

  @IsOptional()
  @IsString()
  razorpaySignature?: string;
}
