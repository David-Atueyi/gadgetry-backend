import type { Category } from '../../category/entities/category.entity.js';
import type { Product } from '../../products/entities/product.entity.js';
import type { ReturnReason, ReturnType } from '../enums/return.enum.js';

export interface ProductLikeForPolicy {
  price: number;
  discountPercent?: number | null;
  isDigital?: boolean;
  isHygiene?: boolean;
  isRefurbished?: boolean;
  isClearance?: boolean;
  returnType?: ReturnType | null;
  returnWindowDays?: number | null;
  returnNote?: string | null;
  category?: CategoryLikeForPolicy | null;
}

export interface CategoryLikeForPolicy {
  returnType?: ReturnType | null;
  returnWindowDays?: number | null;
  parent?: CategoryLikeForPolicy | null;
}

export interface ReturnPolicySnapshot {
  type: ReturnType;
  windowDays: number;
  note: string | null;
  reason: string; // explains resolution/override decisions
}

export interface ReturnEligibilityItem {
  deliveredAt: Date | null;
  returnPolicy: ReturnPolicySnapshot;
  refundedQuantity: number;
  quantity: number;
}

export interface ReturnEligibilityResult {
  ok: boolean;
  reason?: string;
}

export type ProductPolicyInput = ProductLikeForPolicy | Product;
export type CategoryPolicyInput = CategoryLikeForPolicy | Category;
