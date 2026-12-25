import { Type } from 'class-transformer';
import { IsDateString, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, MaxLength, Min, NotEquals } from 'class-validator';

export class CreateBatchDto {
  @Type(() => Number)
  @IsInt()
  productId!: number;

  @IsString()
  @IsNotEmpty({ message: 'Batch number is required' })
  @MaxLength(50)
  batchNumber!: string;

  @IsOptional()
  @IsDateString()
  mfgDate?: string;

  @IsOptional()
  @IsDateString()
  expiryDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  rackLocation?: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  purchaseRate!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  mrp!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  sellingPrice!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1, { message: 'Quantity must be at least 1' })
  quantity!: number;
}

export class AdjustStockDto {
  @Type(() => Number)
  @IsInt()
  batchId!: number;

  @Type(() => Number)
  @IsInt()
  @NotEquals(0, { message: 'Adjustment delta cannot be 0' })
  qtyDelta!: number;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  movementType?: string;

  @IsString()
  @IsNotEmpty({ message: 'Reason / notes is required for stock adjustment' })
  @MaxLength(300)
  notes!: string;
}
