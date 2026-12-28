import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNumber, IsOptional, IsString } from 'class-validator';

export class AdjustmentDto {
  @ApiProperty()
  @IsString()
  sellerId: string;

  @ApiProperty({
    description: 'Signed kobo amount (negative to deduct, positive to credit)',
  })
  @IsNumber()
  amountKobo: number;

  @ApiProperty()
  @IsString()
  reason: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  orderId?: string;
}
