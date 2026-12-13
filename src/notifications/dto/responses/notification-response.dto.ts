import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class NotificationResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  userId: string;

  @ApiProperty({ example: 'review.new' })
  type: string;

  @ApiProperty({ example: 'New review on your product' })
  title: string;

  @ApiProperty({
    example: 'Your product "Wireless Mouse" received a 5-star review.',
  })
  body: string;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: { type: 'string' },
    nullable: true,
    example: { url: '/products/0f0e7d1a-3c2b-4a5e-9f6d-1a2b3c4d5e6f' },
  })
  data: Record<string, string> | null;

  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'When the notification was read; null when unread.',
    example: null,
  })
  readAt: Date | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
}

export class NotificationListResponseDto {
  @ApiProperty({ type: () => [NotificationResponseDto] })
  data: NotificationResponseDto[];

  @ApiProperty({ example: 42 })
  total: number;

  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 20 })
  limit: number;

  @ApiProperty({ example: 3 })
  totalPages: number;

  @ApiProperty({ example: 5, description: 'Unread notification count' })
  unread: number;
}

export class UnreadCountResponseDto {
  @ApiProperty({ example: 5 })
  count: number;
}

export class VapidPublicKeyResponseDto {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'Public VAPID key, or null when web push is not configured on the server.',
    example:
      'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U',
  })
  key: string | null;
}
