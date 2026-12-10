import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { CANCELLATION_REASON_MAX_LENGTH, UPI_REFERENCE_INPUT_MAX_LENGTH } from '../upi-payment';

export const ORDER_STATUS_VALUES = ['PENDING', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED'] as const;
export type OrderStatusType = (typeof ORDER_STATUS_VALUES)[number];

/** The Razorpay checkout result, as nested under `paymentDetails` (the same ids may also be sent flat on the order). */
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

/**
 * Request to place an order. For online payments send `paymentMethod: 'RAZORPAY'` together with the three
 * Razorpay ids returned by checkout (`razorpayOrderId`, `razorpayPaymentId`, `razorpaySignature`), either
 * flat or inside `paymentDetails`. The server verifies them and recomputes the total itself; the browser
 * never decides what the order costs.
 */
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

  /**
   * For `paymentMethod: 'UPI'`: the reference (UTR) the customer's UPI app showed after paying the shop's UPI id.
   * The order is placed with the payment pending until staff confirm it (see upi-payment.ts).
   */
  @IsOptional()
  @IsString()
  @MaxLength(UPI_REFERENCE_INPUT_MAX_LENGTH)
  upiReference?: string;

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
  @MaxLength(CANCELLATION_REASON_MAX_LENGTH)
  reason?: string;
}

export const UPI_REVIEW_OUTCOMES = ['CONFIRMED', 'REJECTED'] as const;

/** Staff decision on a UPI payment: `CONFIRMED` once the money is seen in the bank, `REJECTED` if it never arrived. */
export class ReviewUpiPaymentDto {
  @IsIn(UPI_REVIEW_OUTCOMES, { message: 'outcome must be CONFIRMED or REJECTED' })
  outcome!: (typeof UPI_REVIEW_OUTCOMES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

/**
 * Asks for a Razorpay payment session for the logged-in user's cart.
 * There is deliberately no amount: the server prices the cart itself (see `OrdersService.quote`), so a
 * payment can only ever be opened for the exact total the order will carry. Send the same `couponCode` and
 * `placeOfSupplyStateCode` you will place the order with. A `userId` or `amount` sent by older clients is ignored.
 */
export class CreatePaymentOrderDto {
  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @IsString()
  couponCode?: string;

  @IsOptional()
  @IsString()
  placeOfSupplyStateCode?: string;
}

/** Asks what an order for the cart would cost right now (see `OrdersService.quote`). */
export class QuoteOrderDto {
  /** Defaults to the caller; staff may quote another customer's cart. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  userId?: number;

  @IsOptional()
  @IsString()
  couponCode?: string;

  @IsOptional()
  @IsString()
  placeOfSupplyStateCode?: string;
}

/** The three values Razorpay checkout returns after a payment; the signature proves the payment is genuine. */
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
