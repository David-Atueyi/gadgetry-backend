import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, Matches } from 'class-validator';
import { normalizePhone } from '../../utils/phone.js';

export class UpdateUserDto {
  @ApiPropertyOptional({ example: '08012345678' })
  @IsOptional()
  @Transform(({ value }) => normalizePhone(value) ?? value)
  @Matches(/^\+[1-9]\d{7,14}$/, { message: 'Invalid phone number' })
  phone?: string;
}
