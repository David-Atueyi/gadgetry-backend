import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CategorySummaryResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'Laptops' })
  name: string;
}

export class CategoryResponseDto extends CategorySummaryResponseDto {
  @ApiPropertyOptional({ type: () => [CategorySummaryResponseDto] })
  children?: CategorySummaryResponseDto[];

  @ApiPropertyOptional({ type: () => CategorySummaryResponseDto, nullable: true })
  parent?: CategorySummaryResponseDto | null;
}

