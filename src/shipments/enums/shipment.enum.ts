export enum ShipmentDirection {
  Outbound = 'outbound',
  Return = 'return',
}

export enum ShipmentStatus {
  Pending = 'pending',
  /** Legacy alias kept for compatibility with existing rows/code; ShipBubble uses pending/confirmed. */
  Booked = 'awaiting_pickup',
  Confirmed = 'confirmed',
  PickedUp = 'picked_up',
  InTransit = 'in_transit',
  Delivered = 'delivered', // terminal (ShipBubble "completed")
  Cancelled = 'cancelled',
}
