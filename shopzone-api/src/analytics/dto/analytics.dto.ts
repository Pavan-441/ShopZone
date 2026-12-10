import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';

export class DraftPoItemDto {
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

export class CreateDraftPoDto {
  @Type(() => Number)
  @IsInt()
  supplierId!: number;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => DraftPoItemDto)
  items!: DraftPoItemDto[];
}

export class GenerateEwayBillDto {
  @IsOptional()
  @IsString()
  vehicleNo?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  transportDistanceKm?: number;
}

export class Gstr2aEntryDto {
  @IsString()
  supplierGstin!: string;

  @IsString()
  supplierBillNo!: string;

  @IsOptional()
  @IsString()
  billDate?: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  taxableAmount!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  taxAmount!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  totalAmount!: number;
}

export class Gstr2aReconcileDto {
  @IsOptional()
  @IsString()
  month?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => Gstr2aEntryDto)
  entries!: Gstr2aEntryDto[];
}
