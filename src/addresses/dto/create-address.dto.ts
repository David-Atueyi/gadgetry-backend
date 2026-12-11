import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsLatitude,
  IsLongitude,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { normalizePhone } from '../../utils/phone.js';

export class CreateAddressDto {
  @ApiProperty({ example: 'Home', maxLength: 30 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  label: string;

  @ApiProperty({ example: 'Jane Doe' })
  @IsString()
  @IsNotEmpty()
  recipientName: string;

  @ApiProperty({ example: '08012345678', description: 'Phone number (normalized to E.164)' })
  @IsString()
  @Transform(({ value }) => normalizePhone(value) ?? value)
  @Matches(/^\+[1-9]\d{7,14}$/, { message: 'Invalid phone number' })
  phone: string;

  @ApiProperty({ example: '12 Adeola Odeku St' })
  @IsString()
  @IsNotEmpty()
  line1: string;

  @ApiPropertyOptional({ example: 'Near the mall' })
  @IsOptional()
  @IsString()
  landmark?: string;

  @ApiProperty({ example: 'Lagos' })
  @IsString()
  @IsNotEmpty()
  city: string;

  @ApiProperty({ example: 'Lagos' })
  @IsString()
  @IsNotEmpty()
  state: string;

  @ApiPropertyOptional({ example: 6.5244 })
  @IsOptional()
  @Type(() => Number)
  @IsLatitude()
  latitude?: number;

  @ApiPropertyOptional({ example: 3.3792 })
  @IsOptional()
  @Type(() => Number)
  @IsLongitude()
  longitude?: number;

  @ApiPropertyOptional({ example: false, description: 'Set as the default delivery address' })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

