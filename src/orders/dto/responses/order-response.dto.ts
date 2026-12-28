import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { OrderStatus, PaymentMethod } from '../../enums/order-status.enum.js';

class ShippingAddressSnapshotDto {
  @ApiProperty() fullName: string;
  @ApiProperty() phone: string;
  @ApiProperty() addressLine1: string;
  @ApiPropertyOptional({ nullable: true }) addressLine2?: string | null;
  @ApiProperty() city: string;
  @ApiProperty() state: string;
  @ApiPropertyOptional({ nullable: true }) country?: string | null;
  @ApiPropertyOptional({ nullable: true }) postalCode?: string | null;
  @ApiPropertyOptional({ nullable: true }) addressCode?: number | null;
  @ApiPropertyOptional({ nullable: true }) latitude?: number | null;
  @ApiPropertyOptional({ nullable: true }) longitude?: number | null;
  @ApiPropertyOptional({ nullable: true, type: Object, additionalProperties: true }) formattedAddress?: Record<string, unknown> | null;
}

export class OrderItemResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) orderId: string;
  @ApiProperty({ format: 'uuid' }) productId: string;
  @ApiProperty() name: string;
  @ApiPropertyOptional({ nullable: true, type: String }) image: string | null;
  @ApiProperty({ description: 'Unit price in kobo (bigint as string)', example: '150000' }) unitPriceKobo: string;
  @ApiProperty() quantity: number;
  @ApiProperty({ type: Object, additionalProperties: true, description: 'Return policy snapshot' }) returnPolicy: Record<string, unknown>;
  @ApiProperty() refundedQuantity: number;
  @ApiPropertyOptional({ nullable: true, type: Number }) weightKgSnapshot: number | null;
  @ApiPropertyOptional({ nullable: true, type: Number }) lengthCmSnapshot: number | null;
  @ApiPropertyOptional({ nullable: true, type: Number }) widthCmSnapshot: number | null;
  @ApiPropertyOptional({ nullable: true, type: Number }) heightCmSnapshot: number | null;
}

export class OrderResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) buyerId: string;
  @ApiProperty({ format: 'uuid' }) sellerId: string;
  @ApiProperty({ enum: OrderStatus }) status: OrderStatus;
  @ApiProperty({ description: 'Subtotal in kobo (bigint as string)', example: '150000' }) subtotalKobo: string;
  @ApiProperty({ description: 'Shipping in kobo (bigint as string)', example: '2500' }) shippingKobo: string;
  @ApiProperty({ description: 'Total in kobo (bigint as string)', example: '152500' }) totalKobo: string;
  @ApiProperty({ enum: PaymentMethod }) paymentMethod: PaymentMethod;
  @ApiProperty({ type: ShippingAddressSnapshotDto }) shippingAddress: ShippingAddressSnapshotDto;
  @ApiPropertyOptional({ nullable: true, type: String }) paymentReference: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'uuid' }) checkoutGroupId: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' }) deliveredAt: Date | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' }) returnWindowEndsAt: Date | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' }) paidAt: Date | null;
  @ApiPropertyOptional({ nullable: true, type: String }) checkoutId: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) checkoutUrl: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' }) checkoutExpiresAt: Date | null;
  @ApiPropertyOptional({ nullable: true, type: String }) chargeId: string | null;
  @ApiPropertyOptional({ nullable: true, type: Object, additionalProperties: true, description: 'Stored shipping quote metadata' }) shippingQuote: Record<string, unknown> | null;
  @ApiPropertyOptional({ type: [OrderItemResponseDto] }) items?: OrderItemResponseDto[];
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt: Date;
}

export class CheckoutLineResponseDto {
  @ApiProperty({ format: 'uuid' }) orderId: string;
  @ApiProperty({ format: 'uuid' }) sellerId: string;
  @ApiProperty() paymentReference: string;
  @ApiProperty() checkoutId: string;
  @ApiProperty() checkoutUrl: string;
  @ApiProperty({ type: String, format: 'date-time' }) expiresAt: string;
  @ApiProperty() amountKobo: number;
  @ApiProperty() shippingKobo: number;
  @ApiProperty({ type: Object, additionalProperties: true, description: 'Selected ShipBubble rate' }) rate: Record<string, unknown>;
}

export class CheckoutFailureDto {
  @ApiProperty({ format: 'uuid' }) orderId: string;
  @ApiProperty() error: string;
}

export class CheckoutResponseDto {
  @ApiProperty({ format: 'uuid' }) groupId: string;
  @ApiProperty({ type: [CheckoutLineResponseDto] }) checkouts: CheckoutLineResponseDto[];
  @ApiProperty({ type: [CheckoutFailureDto] }) failures: CheckoutFailureDto[];
}

export class CancelOrderResponseDto {
  @ApiProperty({ format: 'uuid' }) orderId: string;
  @ApiProperty({ enum: OrderStatus }) status: OrderStatus;
}

export class CancelInTransitResponseDto {
  @ApiProperty({ format: 'uuid' }) orderId: string;
  @ApiProperty({ enum: OrderStatus }) status: OrderStatus;
  @ApiProperty({ description: 'Return fee in kobo' }) returnFeeKobo: number;
  @ApiProperty({ description: 'Refund amount in kobo' }) refundKobo: number;
  @ApiProperty({ enum: ['seller', 'platform', 'buyer'] }) responsibleParty: 'seller' | 'platform' | 'buyer';
}

export class DeliveryFailedResponseDto {
  @ApiProperty({ format: 'uuid' }) orderId: string;
  @ApiProperty({ enum: OrderStatus }) status: OrderStatus;
}

export class CourierClaimResponseDto {
  @ApiProperty({ format: 'uuid' }) shipmentId: string;
  @ApiProperty({ format: 'uuid' }) orderId: string;
  @ApiProperty() claimReference: string;
  @ApiProperty() claimStatus: string;
}

export class RetryRefundSkippedResponseDto {
  @ApiProperty() skipped: boolean;
  @ApiProperty() reason: string;
}
