import { Type } from 'class-transformer';
import { IsEmail, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class SupplierDto {
  @IsString()
  @IsNotEmpty({ message: 'Supplier name is required' })
  @MaxLength(150)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  contactPerson?: string;

  @IsString()
  @IsNotEmpty({ message: 'Phone number is required' })
  @MaxLength(15)
  phone!: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(120)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(15)
  gstin?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2)
  stateCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  address?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  paymentTermsDays?: number;
}

export class SupplierPaymentDto {
  @Type(() => Number)
  @IsNumber()
  @Min(0.01, { message: 'Payment amount must be greater than 0' })
  amount!: number;

  @IsString()
  @IsNotEmpty({ message: 'Payment mode is required' })
  @MaxLength(20)
  paymentMode!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  purchaseBillId?: number;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}
