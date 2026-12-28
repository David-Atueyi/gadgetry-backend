import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CategorySummaryResponseDto } from '../../../category/dto/responses/category-response.dto.js';

export class ProductResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  sellerId: string;

  @ApiProperty({ example: 'MacBook Pro 14"' })
  name: string;

  @ApiProperty({ example: 'M3 Pro chip, 18GB RAM, 512GB SSD' })
  description: string;

  @ApiProperty({ example: 1999.99 })
  price: number;

  @ApiProperty({ type: [String], example: ['https://cdn.example.com/mbp14.jpg'] })
  imageUrls: string[];

  @ApiProperty({ example: 15 })
  stock: number;

  @ApiProperty({ example: 10 })
  discountPercent: number;

  @ApiProperty({ example: 1799.99 })
  currentPrice: number;

  @ApiPropertyOptional({ nullable: true, example: 0.8, description: 'Per-unit shipping weight (kg)' })
  weightKg: number | null;

  @ApiPropertyOptional({ nullable: true, example: 30, description: 'Per-unit package length (cm)' })
  lengthCm: number | null;

  @ApiPropertyOptional({ nullable: true, example: 20, description: 'Per-unit package width (cm)' })
  widthCm: number | null;

  @ApiPropertyOptional({ nullable: true, example: 10, description: 'Per-unit package height (cm)' })
  heightCm: number | null;

  @ApiPropertyOptional({ type: [String], nullable: true, example: ['Space Black', 'Silver'] })
  colors: string[] | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'Apple' })
  brand: string | null;

  @ApiPropertyOptional({
    type: 'object',
    nullable: true,
    additionalProperties: { type: 'string' },
    example: { cpu: 'M3 Pro', ram: '18GB', storage: '512GB' },
  })
  specs: Record<string, string> | null;

  @ApiProperty({ example: 4.8 })
  rating: number;

  @ApiProperty({ example: 24 })
  reviewCount: number;

  @ApiProperty({ type: () => CategorySummaryResponseDto })
  category: CategorySummaryResponseDto;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;
}

export class ProductFiltersResponseDto {
  @ApiProperty({ type: [String], example: ['Apple', 'Dell', 'Sony'] })
  brands: string[];

  @ApiProperty({ type: Number, nullable: true, example: 29.99 })
  minPrice: number | null;

  @ApiProperty({ type: Number, nullable: true, example: 2499.99 })
  maxPrice: number | null;
}

