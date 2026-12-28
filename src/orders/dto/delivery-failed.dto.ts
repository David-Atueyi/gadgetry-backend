import { IsOptional, IsString, MaxLength } from 'class-validator';

export class DeliveryFailedDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  reason?: string;
}
