import type { TransformFnParams } from 'class-transformer';
import { Transform, Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

const toBool = ({ value }: TransformFnParams) =>
  value === 'true' || value === true;

export class ListNotificationsDto {
  @ApiPropertyOptional({
    description: 'Only return unread notifications.',
    example: true,
  })
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  unread?: boolean;

  @ApiPropertyOptional({
    description: 'Filter by notification type prefix.',
    example: 'review',
  })
  @IsOptional()
  @IsString()
  type?: string;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit = 20;
}
