import { Type } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export const RECEIPT_MODES = ['CASH', 'UPI', 'CARD', 'BANK'] as const;
export type ReceiptMode = (typeof RECEIPT_MODES)[number];

/** Money a customer paid against their khata, taken by any staff member with the khata module. */
export class KhataReceiptDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount!: number;

  @IsIn(RECEIPT_MODES, {
    message: 'paymentMode must be CASH, UPI, CARD or BANK',
  })
  paymentMode!: ReceiptMode;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}

/** A correction to a khata balance with no money received, by a Manager or Admin, always with a reason. */
export class AdminKhataAdjustDto {
  @IsIn(['CREDIT', 'DEBIT'])
  entryType!: 'CREDIT' | 'DEBIT';

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount!: number;

  @IsString()
  @IsNotEmpty({ message: 'A reason is required for an adjustment' })
  @MaxLength(300)
  notes!: string;
}
