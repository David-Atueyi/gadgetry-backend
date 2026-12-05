import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsUUID } from 'class-validator';

export class CreateEventDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  productId: string;

  @ApiProperty({
    description: 'Tracked user interaction type',
    enum: ['view', 'cart', 'purchase'],
    example: 'view',
  })
  @IsIn(['view', 'cart', 'purchase'])
  type: 'view' | 'cart' | 'purchase';
}
