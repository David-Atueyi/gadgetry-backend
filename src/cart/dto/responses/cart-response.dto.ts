import { ApiProperty } from '@nestjs/swagger';

export class CartProductResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'MacBook Pro 14"' })
  name: string;

  @ApiProperty({ example: 'https://cdn.example.com/mbp14.jpg' })
  image: string;

  @ApiProperty({ example: 1999.99 })
  price: number;

  @ApiProperty({ example: 1799.99 })
  currentPrice: number;

  @ApiProperty({ example: 15 })
  stock: number;

  @ApiProperty({ format: 'uuid' })
  sellerId: string;
}

export class CartItemResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 2 })
  quantity: number;

  @ApiProperty({ type: () => CartProductResponseDto })
  product: CartProductResponseDto;

  @ApiProperty({ example: true })
  available: boolean;

  @ApiProperty({ example: 3599.98 })
  lineTotal: number;
}

export class CartResponseDto {
  @ApiProperty({ type: () => [CartItemResponseDto] })
  items: CartItemResponseDto[];

  @ApiProperty({ example: 3599.98 })
  subtotal: number;

  @ApiProperty({ example: 1 })
  count: number;
}

