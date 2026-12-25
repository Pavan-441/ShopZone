import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class PurchaseOrderItemDto {
  @Type(() => Number)
  @IsInt()
  productId!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  orderedQty!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  expectedRate!: number;
}

export class CreatePurchaseOrderDto {
  @Type(() => Number)
  @IsInt()
  supplierId!: number;

  @IsOptional()
  @IsDateString()
  expectedDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;

  @IsArray()
  @ArrayMinSize(1, { message: 'Purchase order must have at least 1 item' })
  @ValidateNested({ each: true })
  @Type(() => PurchaseOrderItemDto)
  items!: PurchaseOrderItemDto[];
}

export class UpdatePoStatusDto {
  @IsString()
  @IsIn(['DRAFT', 'SENT', 'CANCELLED'])
  status!: 'DRAFT' | 'SENT' | 'CANCELLED';
}

export class PurchaseBillItemDto {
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

  @Type(() => Number)
  @IsInt()
  @Min(1, { message: 'Quantity must be at least 1' })
  qty!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  freeQty?: number;

  @IsOptional()
  @IsIn(['BASE', 'SECONDARY'])
  unitMode?: 'BASE' | 'SECONDARY';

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

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  gstRate?: number;
}

export class CreatePurchaseBillDto {
  @Type(() => Number)
  @IsInt()
  supplierId!: number;

  @IsString()
  @IsNotEmpty({ message: 'Supplier invoice/bill number is required' })
  @MaxLength(50)
  supplierBillNo!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  purchaseOrderId?: number;

  @IsOptional()
  @IsDateString()
  billDate?: string;

  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  discountAmount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  paidAmount?: number;

  @IsArray()
  @ArrayMinSize(1, { message: 'Purchase bill must have at least 1 item' })
  @ValidateNested({ each: true })
  @Type(() => PurchaseBillItemDto)
  items!: PurchaseBillItemDto[];
}
