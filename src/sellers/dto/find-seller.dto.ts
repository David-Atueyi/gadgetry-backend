// dto/find-sellers.dto.ts
import { ApiPropertyOptional } from '@nestjs/swagger';
import type { TransformFnParams } from 'class-transformer';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

const toBool = ({ value }: TransformFnParams) =>
  value === 'true' || value === true;

export class FindSellersDto {
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsString()
  city?: string;

  @ApiPropertyOptional({
    description: 'Filter by store online status',
    enum: ['online', 'offline'],
    example: 'online',
  })
  @IsOptional()
  @IsIn(['online', 'offline'])
  status?: 'online' | 'offline';

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(5)
  minRating?: number;

  @IsOptional()
  @IsString()
  location?: string;

  @ApiPropertyOptional({
    description: 'User latitude for distance calculation and nearest sort',
    example: 40.7128,
  })
  @IsOptional()
  @Type(() => Number)
  @IsLatitude()
  lat?: number;

  @ApiPropertyOptional({
    description: 'User longitude for distance calculation and nearest sort',
    example: -74.006,
  })
  @IsOptional()
  @Type(() => Number)
  @IsLongitude()
  lng?: number;

  @ApiPropertyOptional({
    description: 'Search radius in km (requires lat & lng)',
    enum: [5, 10, 25, 50],
    example: 25,
  })
  @IsOptional()
  @Type(() => Number)
  @IsIn([5, 10, 25, 50])
  radiusKm?: number;

  @ApiPropertyOptional({
    description: 'Sort order',
    enum: ['relevance', 'nearest', 'rating', 'products', 'newest'],
    default: 'relevance',
    example: 'nearest',
  })
  @IsOptional()
  @IsIn(['relevance', 'nearest', 'rating', 'products', 'newest'])
  sort?: string;

  @ApiPropertyOptional({ default: 1, minimum: 1, example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({ default: 12, minimum: 1, maximum: 50, example: 12 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit = 12;
}
