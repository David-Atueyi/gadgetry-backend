import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

export class SellerDecisionDto {
  @ApiProperty()
  @IsBoolean()
  wantItemBack: boolean;
}
