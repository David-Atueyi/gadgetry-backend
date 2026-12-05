import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export class SetRoleDto {
  @ApiProperty({
    description: 'Target role to assign to the user',
    enum: ['customer', 'seller'],
    example: 'seller',
  })
  @IsIn(['customer', 'seller'])
  role: 'customer' | 'seller';
}
