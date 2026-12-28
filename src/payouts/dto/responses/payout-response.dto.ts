import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PayoutStatus } from '../../enums/payout-status.enum.js';
import { LedgerEntryStatus, LedgerEntryType } from '../../../ledger/enums/ledger.enum.js';

export class SellerBalanceResponseDto {
  @ApiProperty({ description: 'Held balance in kobo', example: 0 }) heldKobo: number;
  @ApiProperty({ description: 'Available balance in kobo (not linked to payout)', example: 0 }) availableKobo: number;
  @ApiProperty({ type: String, format: 'date-time' }) nextPayoutAt: Date;
  @ApiProperty({ example: 'NGN' }) currency: string;
}

export class PayoutResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) sellerId: string;
  @ApiProperty({ type: String, format: 'date-time' }) weekStart: Date;
  @ApiProperty({ type: String, format: 'date-time' }) weekEnd: Date;
  @ApiProperty({ description: 'Payout amount in kobo (bigint as string)', example: '100000' }) amountKobo: string;
  @ApiProperty({ description: 'Payout fee in kobo (bigint as string)', example: '5000' }) feeKobo: string;
  @ApiProperty({ enum: PayoutStatus }) status: PayoutStatus;
  @ApiPropertyOptional({ nullable: true, type: String }) providerReference: string | null;
  @ApiPropertyOptional({ nullable: true, type: Object, additionalProperties: true }) bankAccountSnapshot: Record<string, unknown> | null;
  @ApiPropertyOptional({ nullable: true, type: String }) failureReason: string | null;
  @ApiProperty() attempts: number;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt: Date;
}

export class LedgerEntryResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'uuid' }) sellerId: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'uuid' }) orderId: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'uuid' }) returnRequestId: string | null;
  @ApiProperty({ enum: LedgerEntryType }) type: LedgerEntryType;
  @ApiProperty({ description: 'Signed amount in kobo (bigint as string)', example: '100000' }) amountKobo: string;
  @ApiProperty({ enum: LedgerEntryStatus }) status: LedgerEntryStatus;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' }) availableAt: Date | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'uuid' }) payoutId: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) note: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) idempotencyKey: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: Date;
}

export class BankAccountResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) sellerId: string;
  @ApiProperty() bankCode: string;
  @ApiProperty() accountNumber: string;
  @ApiProperty() accountName: string;
  @ApiPropertyOptional({ nullable: true, type: String }) providerRecipientId: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' }) verifiedAt: Date | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt: Date;
}

export class PayoutRunResultDto {
  @ApiPropertyOptional({ format: 'uuid' }) sellerId?: string;
  @ApiPropertyOptional() skipped?: boolean;
  @ApiPropertyOptional() reason?: string;
  @ApiPropertyOptional({ format: 'uuid' }) payoutId?: string;
  @ApiPropertyOptional() status?: string;
  @ApiPropertyOptional() error?: string;
  @ApiPropertyOptional() providerPayoutId?: string;
  @ApiPropertyOptional() balanceKobo?: number;
  @ApiPropertyOptional() bachsAvailableKobo?: number;
}

export class PayoutRunResponseDto {
  @ApiPropertyOptional() skipped?: boolean;
  @ApiPropertyOptional() reason?: string;
  @ApiProperty({ type: String, format: 'date-time' }) weekStart: Date;
  @ApiProperty({ type: String, format: 'date-time' }) weekEnd: Date;
  @ApiPropertyOptional({ type: [PayoutRunResultDto] }) results?: PayoutRunResultDto[];
}

export class PayoutActionSkippedResponseDto {
  @ApiProperty() skipped: boolean;
  @ApiProperty() reason: string;
}
