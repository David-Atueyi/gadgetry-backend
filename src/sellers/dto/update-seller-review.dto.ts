import { PartialType } from '@nestjs/swagger';
import { CreateSellerReviewDto } from './create-seller-review.dto.js';

export class UpdateSellerReviewDto extends PartialType(CreateSellerReviewDto) {}
