import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ReturnFaultParty, ReturnStatus } from '../../enums/return.enum.js';

export class ReturnRequestResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) orderItemId: string;
  @ApiProperty({ format: 'uuid' }) buyerId: string;
  @ApiProperty({ format: 'uuid' }) sellerId: string;
  @ApiProperty({ description: 'Return reason', example: 'defective' }) reason: string;
  @ApiPropertyOptional({ enum: ReturnFaultParty, nullable: true }) faultParty: ReturnFaultParty | null;
  @ApiProperty({ type: [String] }) photos: string[];
  @ApiProperty({ enum: ReturnStatus }) status: ReturnStatus;
  @ApiPropertyOptional({ nullable: true, type: String }) decisionNote: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'uuid' }) adminId: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'uuid' }) returnShipmentId: string | null;
  @ApiProperty({ description: 'Refund amount in kobo (bigint as string)', example: '0' }) refundKobo: string;
  @ApiProperty({ description: 'Return shipping cost in kobo (bigint as string)', example: '0' }) returnShippingKobo: string;
  @ApiPropertyOptional({ nullable: true, type: String }) returnShippingPaidBy: string | null;
  @ApiProperty({ description: 'Lost processing fee in kobo (bigint as string)', example: '0' }) lostProcessingFeeKobo: string;
  @ApiProperty() unusedConfirmed: boolean;
  @ApiProperty() quantity: number;
  @ApiPropertyOptional({ nullable: true, type: String }) description: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' }) sellerRespondBy: Date | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' }) adminRemindedAt: Date | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' }) receivedAt: Date | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' }) resolvedAt: Date | null;
  @ApiProperty() appealCount: number;
  @ApiPropertyOptional({ nullable: true, type: String }) appealNote: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) appealDecision: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) appealDecisionNote: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' }) appealResolvedAt: Date | null;
  @ApiPropertyOptional({ nullable: true, type: String }) refundFailureReason: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt: Date;
}
