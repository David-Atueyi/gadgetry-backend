import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class AppealDto {
  @ApiProperty({ description: 'Reason for appealing the rejected return decision' })
  @IsString()
  @IsNotEmpty()
  note: string;
}
