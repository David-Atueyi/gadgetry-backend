import { ApiProperty } from '@nestjs/swagger';

export class SellerReviewAuthorResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'Alex Rivera' })
  name: string;

  @ApiProperty({ type: String, nullable: true, example: 'https://lh3.googleusercontent.com/a/avatar' })
  picture: string | null;
}

export class SellerReviewResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ minimum: 1, maximum: 5, example: 5 })
  rating: number;

  @ApiProperty({ type: String, nullable: true, example: 'Responsive seller and fast shipping.' })
  comment: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: () => SellerReviewAuthorResponseDto })
  user: SellerReviewAuthorResponseDto;
}

export class CreatedSellerReviewResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ minimum: 1, maximum: 5, example: 5 })
  rating: number;

  @ApiProperty({ type: String, nullable: true, example: 'Responsive seller and fast shipping.' })
  comment: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
}

export class UpdatedSellerReviewResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ minimum: 1, maximum: 5, example: 4 })
  rating: number;

  @ApiProperty({ type: String, nullable: true, example: 'Updated store review.' })
  comment: string | null;
}

