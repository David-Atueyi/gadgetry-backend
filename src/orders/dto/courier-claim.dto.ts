import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class CourierClaimDto {
  @ApiProperty()
  @IsString()
  claimReference: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  claimStatus?: string;
}
