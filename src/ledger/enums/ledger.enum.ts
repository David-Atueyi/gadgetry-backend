export enum LedgerEntryType {
  Sale = 'sale',
  RefundReversal = 'refund_reversal',
  ReturnShippingDeduction = 'return_shipping_deduction',
  ChargebackFee = 'chargeback_fee',
  Payout = 'payout',
  PayoutFee = 'payout_fee',
  Adjustment = 'adjustment',
}

export enum LedgerEntryStatus {
  Held = 'held',
  Frozen = 'frozen',
  Available = 'available',
  Paid = 'paid',
  Void = 'void',
}
