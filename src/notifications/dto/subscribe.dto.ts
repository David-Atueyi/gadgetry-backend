import { Type } from 'class-transformer';
import { IsNotEmpty, IsString, IsUrl, ValidateNested } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

class KeysDto {
  @ApiProperty({
    description: 'Browser push subscription p256dh key.',
    example:
      'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
  })
  @IsString()
  @IsNotEmpty()
  p256dh: string;

  @ApiProperty({
    description: 'Browser push subscription auth secret.',
    example: 'tBHItJI5svbpez7KI4CCXg',
  })
  @IsString()
  @IsNotEmpty()
  auth: string;
}

export class SubscribeDto {
  @ApiProperty({
    description: 'Push service endpoint URL for this browser.',
    example: 'https://fcm.googleapis.com/fcm/send/abc123:APA91b...',
  })
  @IsUrl()
  endpoint: string;

  @ApiProperty({ type: () => KeysDto })
  @ValidateNested()
  @Type(() => KeysDto)
  keys: KeysDto;
}

export class UnsubscribeDto {
  @ApiProperty({
    description: 'Push service endpoint URL to remove.',
    example: 'https://fcm.googleapis.com/fcm/send/abc123:APA91b...',
  })
  @IsUrl()
  endpoint: string;
}
