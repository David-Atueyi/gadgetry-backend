import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsString } from 'class-validator';

export class CancelInTransitDto {
  @ApiProperty({ enum: ['seller', 'platform', 'buyer'] })
  @IsIn(['seller', 'platform', 'buyer'])
  responsibleParty: 'seller' | 'platform' | 'buyer';

  @ApiProperty()
  @IsString()
  reason: string;
}
