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

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  categories?: string[];

  @IsOptional()
  @IsUrl()
  logoUrl?: string;

  @IsOptional() 
  @Type(() => Number) 
  @IsLatitude() 
  latitude?: number;

  @IsOptional() 
  @Type(() => Number) 
  @IsLongitude() 
  longitude?: number;

  @IsOptional()
  @IsUrl()
  bannerUrl?: string;

  @IsOptional()
  @IsIn(['online', 'offline'])
  onlineStatus?: 'online' | 'offline';
}
