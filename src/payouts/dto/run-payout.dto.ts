import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class RunPayoutDto {
  @ApiPropertyOptional({
    description:
      'ISO date for week start (Sunday 00:00 Africa/Lagos). If omitted uses current week.',
  })
  @IsOptional()
  @IsString()
  weekStart?: string;
}
