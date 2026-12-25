import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

/** REFUND_ORIGINAL: money back the way it was paid. REFUND_KHATA: only for old orders that were put on khata. */
export const RETURN_RESOLUTIONS = ['REFUND_ORIGINAL', 'REFUND_KHATA', 'REPLACEMENT'] as const;
export const RETURN_CONDITIONS = ['SEALED_RESELLABLE', 'DAMAGED', 'EXPIRED'] as const;
export const REVIEW_STATUSES = ['APPROVED', 'COMPLETED', 'REJECTED'] as const;

export class CreateReturnItemDto {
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
  @IsInt()
  @Min(1)
  batchId?: number;

  @IsOptional()
  @IsIn(RETURN_CONDITIONS)
  condition?: string;
}

export class CreateReturnDto {
  @IsString()
  @MaxLength(300)
  reason!: string;

  @IsOptional()
  @IsIn(RETURN_RESOLUTIONS)
  resolution?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateReturnItemDto)
  items!: CreateReturnItemDto[];
}

export class ReviewReturnItemDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  id?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  productId?: number;

  @IsIn(RETURN_CONDITIONS)
  condition!: string;
}

export class ReviewReturnDto {
  @IsIn(REVIEW_STATUSES)
  status!: string;

  @IsOptional()
  @IsIn(RETURN_RESOLUTIONS)
  resolution?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReviewReturnItemDto)
  items?: ReviewReturnItemDto[];

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}
