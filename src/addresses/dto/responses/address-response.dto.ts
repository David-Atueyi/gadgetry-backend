import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class AddressResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  userId: string;

  @ApiProperty({ example: 'Home' })
  label: string;

  @ApiProperty({ example: 'Jane Doe' })
  recipientName: string;

  @ApiProperty({ example: '+2348012345678' })
  phone: string;

  @ApiProperty({ example: '12 Adeola Odeku St' })
  line1: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'Near the mall' })
  landmark: string | null;

  @ApiProperty({ example: 'Lagos' })
  city: string;

  @ApiProperty({ example: 'Lagos' })
  state: string;

  @ApiPropertyOptional({ type: Number, nullable: true, example: 6.5244 })
  latitude: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true, example: 3.3792 })
  longitude: number | null;

  @ApiProperty({ example: false })
  isDefault: boolean;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;
}
