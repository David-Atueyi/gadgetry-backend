import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsString } from 'class-validator';

export class ResolveFrozenLedgerDto {
  @ApiProperty({ enum: ['unfreeze', 'void'] })
  @IsIn(['unfreeze', 'void'])
  action: 'unfreeze' | 'void';

  @ApiProperty({ description: 'Required admin note explaining the decision' })
  @IsString()
  note: string;
}
