export enum ReturnStatus {
  Requested = 'requested',
  AwaitingSeller = 'awaiting_seller_decision',
  Approved = 'approved',
  Rejected = 'rejected',
  Shipping = 'shipping',
  Received = 'received',
  Inspected = 'inspected',
  Refunded = 'refunded',
  Closed = 'closed',
}

export enum ReturnFaultParty {
  Buyer = 'buyer',
  Seller = 'seller',
  Platform = 'platform',
}

export const RETURN_TYPES = ['none', 'defect_only', 'change_of_mind'] as const;
export type ReturnType = (typeof RETURN_TYPES)[number];

export type ReturnReason =
  | 'defective'
  | 'wrong_item'
  | 'not_as_described'
  | 'changed_mind';
