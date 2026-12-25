import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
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
  @MaxLength(300)
  notes?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => DraftPoItemDto)
  items!: DraftPoItemDto[];
}

/** Numbers issued by the government e-invoice / e-way bill portal. An empty text clears a number entered by mistake. */
export class PortalNumbersDto {
  @IsOptional()
  @Matches(/^([0-9a-fA-F]{64})?$/, { message: 'IRN must be the 64-character code from the portal' })
  irn?: string;

  @IsOptional()
  @Matches(/^(\d{8,20})?$/, { message: 'Acknowledgement number must be digits only' })
  ackNo?: string;

  @IsOptional()
  @Matches(/^(\d{12})?$/, { message: 'E-way bill number must be 12 digits' })
  ewayBillNo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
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
