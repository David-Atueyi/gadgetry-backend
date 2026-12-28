import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { RETURN_TYPES } from '../../returns/enums/return.enum.js';
import type { ReturnType } from '../../returns/enums/return.enum.js';

export class CreateProductDto {
  @IsString()
  name: string;

  @IsString()
  description: string;

  @ApiProperty({ description: 'Base product price', example: 1999.99 })
  @IsNumber()
  @Min(0)
  price: number;

  @ApiProperty({
    description: 'Product image URLs',
    type: [String],
    example: ['https://cdn.example.com/mbp14.jpg'],
  })
  @IsArray()
  @IsString({ each: true })
  imageUrls: string[];

  @IsUUID()
  categoryId: string;

  @IsInt()
  @Min(0)
  stock: number;

  @ApiProperty({ description: 'Shipping weight per unit in kilograms', example: 0.8 })
  @IsNumber()
  @Min(0.001)
  weightKg: number;

  @ApiProperty({ description: 'Package length per unit in centimetres', example: 30 })
  @IsNumber()
  @Min(0.1)
  lengthCm: number;

  @ApiProperty({ description: 'Package width per unit in centimetres', example: 20 })
  @IsNumber()
  @Min(0.1)
  widthCm: number;

  @ApiProperty({ description: 'Package height per unit in centimetres', example: 10 })
  @IsNumber()
  @Min(0.1)
  heightCm: number;

  @ApiPropertyOptional({
    description: 'Percentage discount (0-100)',
    example: 10,
    minimum: 0,
    maximum: 100,
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  discountPercent?: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  colors?: string[];

  @IsOptional() 
  @IsString() 
  brand?: string;

  @ApiPropertyOptional({
    description: 'Key-value technical specifications',
    type: 'object',
    additionalProperties: { type: 'string' },
    example: { cpu: 'M3 Pro', ram: '18GB', storage: '512GB' },
  })
  @IsOptional()
  @IsObject()
  specs?: Record<string, string>;

  @ApiPropertyOptional({ enum: RETURN_TYPES, description: 'Seller override; can only be stricter than category/platform policy.' })
  @IsOptional()
  @IsEnum(RETURN_TYPES)
  returnType?: ReturnType;

  @ApiPropertyOptional({ example: 7, description: 'Seller override return window in days (capped by platform/category).' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  returnWindowDays?: number;

  @ApiPropertyOptional({ example: 'Item must be unopened.' })
  @IsOptional()
  @IsString()
  returnNote?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isRefurbished?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isHygiene?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isDigital?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isClearance?: boolean;
}
