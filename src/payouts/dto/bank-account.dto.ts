import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';

export class BankAccountDto {
  @ApiProperty()
  @IsString()
  bankCode: string;

  @ApiProperty()
  @IsString()
  accountNumber: string;

  @ApiProperty()
  @IsString()
  accountName: string;
}
