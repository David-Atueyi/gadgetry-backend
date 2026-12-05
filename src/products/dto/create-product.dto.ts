import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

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
}
