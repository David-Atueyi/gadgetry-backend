import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ProductResponseDto } from '../../../products/dto/responses/product-response.dto.js';

export class SellerPublicResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'Tech Hub' })
  storeName: string;

  @ApiProperty({ example: 'Authorized Apple & Audio Reseller' })
  subTitle: string;

  @ApiProperty({ example: 'Curated laptops, phones, and accessories.' })
  description: string;

  @ApiProperty({ example: 'New York' })
  city: string;

  @ApiProperty({ example: '123 Main St, Manhattan' })
  address: string;

  @ApiProperty({ type: [String], example: ['Laptops', 'Audio'] })
  categories: string[];

  @ApiProperty({ type: String, nullable: true, example: 'https://cdn.example.com/logo.png' })
  logoUrl: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'https://cdn.example.com/banner.png' })
  bannerUrl: string | null;

  @ApiProperty({ enum: ['online', 'offline'], example: 'online' })
  onlineStatus: 'online' | 'offline';

  @ApiProperty({ example: 150 })
  totalSales: number;

  @ApiProperty({ example: 4.7 })
  rating: number;

  @ApiProperty({ example: 32 })
  reviewCount: number;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiPropertyOptional({ example: 18 })
  productCount?: number;

  @ApiPropertyOptional({ example: 3.4 })
  distanceKm?: number;
}

export class SellerProductsPreviewDto {
  @ApiProperty({ type: () => [ProductResponseDto] })
  data: ProductResponseDto[];

  @ApiProperty({ example: 18 })
  total: number;
}

export class SellerDetailResponseDto extends SellerPublicResponseDto {
  @ApiProperty({ format: 'uuid' })
  sellerId: string;

  @ApiProperty({ type: () => SellerProductsPreviewDto })
  products: SellerProductsPreviewDto;
}

export class SellerMineResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'Tech Hub' })
  storeName: string;

  @ApiProperty({ example: '+1-555-0199' })
  phone: string;

  @ApiProperty({ example: '123 Main St, Manhattan' })
  address: string;

  @ApiProperty({ example: 'Authorized Apple & Audio Reseller' })
  subTitle: string;

  @ApiProperty({ example: 'Curated laptops, phones, and accessories.' })
  description: string;

  @ApiProperty({ type: String, nullable: true })
  logoUrl: string | null;

  @ApiProperty({ type: String, nullable: true })
  bannerUrl: string | null;

  @ApiProperty({ example: 'New York' })
  city: string;

  @ApiProperty({ type: [String], example: ['Laptops', 'Audio'] })
  categories: string[];

  @ApiProperty({ type: String, nullable: true })
  catalog: string | null;

  @ApiProperty({ example: 150 })
  totalSales: number;

  @ApiProperty({ type: Number, nullable: true, example: 40.7128 })
  latitude: number | null;

  @ApiProperty({ type: Number, nullable: true, example: -74.006 })
  longitude: number | null;

  @ApiProperty({ enum: ['online', 'offline'], example: 'online' })
  onlineStatus: 'online' | 'offline';

  @ApiProperty({ example: 4.7 })
  rating: number;

  @ApiProperty({ example: 32 })
  reviewCount: number;

  @ApiProperty({ enum: ['pending', 'approved', 'rejected'], example: 'approved' })
  status: 'pending' | 'approved' | 'rejected';

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
}

export class SellerFilterCountDto {
  @ApiProperty({ example: 'New York' })
  name: string;

  @ApiProperty({ example: 12 })
  count: number;
}

export class SellerFiltersResponseDto {
  @ApiProperty({ type: () => [SellerFilterCountDto] })
  cities: SellerFilterCountDto[];

  @ApiProperty({ type: () => [SellerFilterCountDto] })
  categories: SellerFilterCountDto[];

  @ApiProperty({ type: [Number], example: [5, 10, 25, 50] })
  radiusOptions: number[];
}

export class SellerStatsResponseDto {
  @ApiProperty({ example: 42 })
  totalStores: number;

  @ApiProperty({ example: 19 })
  activeNow: number;

  @ApiProperty({ example: 8 })
  specialties: number;
}

export class SellerApplicationStatusResponseDto {
  @ApiProperty({ enum: ['pending', 'approved', 'rejected'], example: 'pending' })
  status: 'pending' | 'approved' | 'rejected';
}

export class SellerApplicationUserDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'Alex Rivera' })
  name: string;

  @ApiProperty({ example: 'alex@example.com' })
  email: string;
}

export class SellerApplicationAdminResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'Tech Hub' })
  storeName: string;

  @ApiProperty({ example: '+1-555-0199' })
  phone: string;

  @ApiProperty({ enum: ['pending', 'approved', 'rejected'], example: 'pending' })
  status: 'pending' | 'approved' | 'rejected';

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: () => SellerApplicationUserDto })
  user: SellerApplicationUserDto;
}

