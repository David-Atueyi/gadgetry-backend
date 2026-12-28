import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';

export class CreateReturnDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  orderItemId: string;

  @ApiProperty({ enum: ['defective', 'wrong_item', 'not_as_described', 'changed_mind'] })
  @IsString()
  reason: any;

  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(1)
  quantity: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(6)
  @IsString({ each: true })
  photos: string[];

  @ApiProperty({ default: false })
  @IsBoolean()
  unusedConfirmed: boolean;
}
