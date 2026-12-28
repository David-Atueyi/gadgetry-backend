import { Injectable } from '@nestjs/common';
import config from '../config/keys.js';
import { toKobo } from '../utils/money.js';
import type { ReturnReason, ReturnType } from './enums/return.enum.js';
import type {
  CategoryLikeForPolicy,
  ProductLikeForPolicy,
  ReturnEligibilityItem,
  ReturnEligibilityResult,
  ReturnPolicySnapshot,
} from './interfaces/return-policy.interface.js';


export function isFaultReason(reason: ReturnReason): boolean {
  return reason !== 'changed_mind';
}

const TYPE_RANK: Record<ReturnType, number> = {
  none: 0,
  defect_only: 1,
  change_of_mind: 2,
};

function stricter(a: ReturnType, b: ReturnType): ReturnType {
  return TYPE_RANK[a] <= TYPE_RANK[b] ? a : b;
}

function isStricterOrEqual(candidate: ReturnType, baseline: ReturnType): boolean {
  return TYPE_RANK[candidate] <= TYPE_RANK[baseline];
}

@Injectable()
export class ReturnPolicyService {
  resolve(product: ProductLikeForPolicy): ReturnPolicySnapshot {
    const reasons: string[] = [];

    // 1) Force overrides
    if (product.isDigital) {
      return {
        type: 'none',
        windowDays: this.capWindow(product.returnWindowDays, this.categoryWindow(product.category)),
        note: product.returnNote ?? null,
        reason: 'Digital goods are not returnable (forced override).',
      };
    }
    if (product.isHygiene || product.isRefurbished || product.isClearance) {
      const forced: ReturnType = 'defect_only';
      const categoryType = this.resolveCategoryType(product.category);
      const platformType = this.platformDefaultType(product);
      const baseline = categoryType ?? platformType;
      // forced is already stricter/equal to anything except maybe none; baseline may be none but force says defect_only - spec says force overrides first.
      const windowDays = this.capWindow(product.returnWindowDays, this.categoryWindow(product.category));
      return {
        type: forced,
        windowDays,
        note: product.returnNote ?? null,
        reason: 'Hygiene/refurbished/clearance items are defect-only (forced override).',
      };
    }

    // 2) category/platform baseline
    const categoryType = this.resolveCategoryType(product.category);
    const platformType = this.platformDefaultType(product);
    const baseline = categoryType ?? platformType;

    let type: ReturnType = baseline;
    if (product.returnType) {
      if (isStricterOrEqual(product.returnType, baseline)) {
        type = product.returnType;
        if (product.returnType !== baseline) {
          reasons.push(`Seller override applied (${product.returnType}) because it is stricter than baseline (${baseline}).`);
        }
      } else {
        type = baseline;
        reasons.push(
          `Seller override ignored (${product.returnType}) because it is looser than baseline (${baseline}).`,
        );
      }
    }

    const windowDays = this.capWindow(product.returnWindowDays, this.categoryWindow(product.category));

    return {
      type,
      windowDays,
      note: product.returnNote ?? null,
      reason: reasons.join(' ') || `Resolved from ${categoryType ? 'category' : 'platform default'} policy.`,
    };
  }

  platformDefaultType(product: ProductLikeForPolicy): ReturnType {
    const currentPrice = product.price * (1 - (product.discountPercent ?? 0) / 100);
    const priceKobo = toKobo(currentPrice);
    return priceKobo >= config.priceThresholdKobo ? 'change_of_mind' : 'defect_only';
  }

  resolveCategoryType(category?: CategoryLikeForPolicy | null): ReturnType | null {
    let cur: CategoryLikeForPolicy | null | undefined = category;
    while (cur) {
      if (cur.returnType) return cur.returnType;
      cur = cur.parent;
    }
    return null;
  }

  categoryWindow(category?: CategoryLikeForPolicy | null): number | null {
    let cur: CategoryLikeForPolicy | null | undefined = category;
    while (cur) {
      if (cur.returnWindowDays != null) return cur.returnWindowDays;
      cur = cur.parent;
    }
    return null;
  }

  capWindow(productWindow?: number | null, categoryWindow?: number | null): number {
    const max = config.returnWindowDays;
    const candidates = [max, productWindow, categoryWindow].filter(
      (v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0,
    );
    return Math.min(...candidates);
  }
}

export function canReturn(
  item: ReturnEligibilityItem,
  reason: ReturnReason,
  now: Date,
  requestedQuantity = 1,
): ReturnEligibilityResult {
  if (!item.deliveredAt) {
    return { ok: false, reason: 'Order has not been delivered yet.' };
  }
  if (requestedQuantity < 1) {
    return { ok: false, reason: 'Quantity must be at least 1.' };
  }
  const remaining = item.quantity - item.refundedQuantity;
  if (requestedQuantity > remaining) {
    return { ok: false, reason: 'Requested quantity exceeds returnable quantity.' };
  }

  const windowDays = item.returnPolicy.windowDays;
  const windowEnds = new Date(item.deliveredAt.getTime() + windowDays * 24 * 60 * 60 * 1000);
  if (now.getTime() > windowEnds.getTime()) {
    return { ok: false, reason: 'Return window has expired.' };
  }

  if (isFaultReason(reason)) {
    // Faulty/wrong/not-as-described: allowed for every type including none, within 7 days of deliveredAt.
    // Window is already capped by policy (max 7 in resolver) but we enforce deliveredAt-based window above.
    return { ok: true };
  }

  // changed_mind
  if (item.returnPolicy.type !== 'change_of_mind') {
    return { ok: false, reason: 'Changed-mind returns are not allowed for this item.' };
  }

  return { ok: true };
}
