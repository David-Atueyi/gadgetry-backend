export enum OrderStatus {
  PendingPayment = 'pending_payment',
  Paid = 'paid',
  AwaitingPickup = 'awaiting_pickup',
  InTransit = 'in_transit',
  Delivered = 'delivered',
  Completed = 'completed',
  Cancelled = 'cancelled',
  Refunded = 'refunded',
  PartiallyRefunded = 'partially_refunded',
}

export enum PaymentMethod {
  Bachs = 'bachs',
}
