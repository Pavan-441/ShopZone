import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class AddressDto {
  @IsString()
  @IsNotEmpty({ message: 'Full name is required' })
  @MinLength(2, { message: 'Full name must be between 2 and 100 characters' })
  @MaxLength(100, { message: 'Full name must be between 2 and 100 characters' })
  fullName!: string;

  @IsString()
  @IsNotEmpty({ message: 'Phone number is required' })
  @Matches(/^[6-9]\d{9}$/, { message: 'Enter a valid 10-digit mobile number' })
  phone!: string;

  @IsString()
  @IsNotEmpty({ message: 'Address is required' })
  @MinLength(5, { message: 'Address must be between 5 and 300 characters' })
  @MaxLength(300, { message: 'Address must be between 5 and 300 characters' })
  street!: string;

  @IsString()
  @IsNotEmpty({ message: 'City is required' })
  @MaxLength(80, { message: 'City is too long' })
  city!: string;

  @IsString()
  @IsNotEmpty({ message: 'State is required' })
  @MaxLength(80, { message: 'State is too long' })
  state!: string;

  @IsString()
  @IsNotEmpty({ message: 'PIN code is required' })
  @Matches(/^\d{6}$/, { message: 'Enter a 6-digit PIN code' })
  pinCode!: string;

  @IsOptional()
  @IsBoolean()
  makeDefault?: boolean;
}
