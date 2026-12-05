import { ApiProperty } from '@nestjs/swagger';

export class ReviewAuthorResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'Alex Rivera' })
  name: string;

  @ApiProperty({ type: String, nullable: true, example: 'https://lh3.googleusercontent.com/a/avatar' })
  picture: string | null;
}

export class ReviewResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ minimum: 1, maximum: 5, example: 5 })
  rating: number;

  @ApiProperty({ type: String, nullable: true, example: 'Works great and arrived fast.' })
  comment: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: () => ReviewAuthorResponseDto })
  user: ReviewAuthorResponseDto;
}

export class CreatedReviewResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ minimum: 1, maximum: 5, example: 5 })
  rating: number;

  @ApiProperty({ type: String, nullable: true, example: 'Works great and arrived fast.' })
  comment: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
}

export class UpdatedReviewResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ minimum: 1, maximum: 5, example: 4 })
  rating: number;

  @ApiProperty({ type: String, nullable: true, example: 'Updated review comment.' })
  comment: string | null;
}

