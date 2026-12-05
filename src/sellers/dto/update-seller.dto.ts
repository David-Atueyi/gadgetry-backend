import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsIn, IsLatitude, IsLongitude, IsOptional, IsString, IsUrl } from 'class-validator';

export class UpdateSellerDto {
  @IsOptional()
  @IsString()
  storeName?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  city?: string;

  @IsOptional()
  @IsString()
  subTitle?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({
    description: 'Store product categories',
    type: [String],
    example: ['Laptops', 'Audio'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  categories?: string[];

  @ApiPropertyOptional({
    description: 'Store logo URL',
    example: 'https://cdn.example.com/logo.png',
  })
  @IsOptional()
  @IsUrl()
  logoUrl?: string;

  @ApiPropertyOptional({
    description: 'Store latitude (-90 to 90)',
    example: 40.7128,
  })
  @IsOptional() 
  @Type(() => Number) 
  @IsLatitude() 
  latitude?: number;

  @ApiPropertyOptional({
    description: 'Store longitude (-180 to 180)',
    example: -74.006,
  })
  @IsOptional() 
  @Type(() => Number) 
  @IsLongitude() 
  longitude?: number;

  @ApiPropertyOptional({
    description: 'Store banner URL',
    example: 'https://cdn.example.com/banner.png',
  })
  @IsOptional()
  @IsUrl()
  bannerUrl?: string;

  @ApiPropertyOptional({
    description: 'Store online status',
    enum: ['online', 'offline'],
    example: 'online',
  })
  @IsOptional()
  @IsIn(['online', 'offline'])
  onlineStatus?: 'online' | 'offline';
}
