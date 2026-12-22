import { Injectable } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { num } from '../common/http';

export type PromotionConditionType =
  | 'min_amount'
  | 'contains_product'
  | 'customer_group'
  | 'facet';

export type PromotionActionType =
  | 'order_percentage'
  | 'order_fixed'
  | 'line_fixed'
  | 'free_shipping';

export interface PricingLineInput {
  sku: string;
  name: string;
  quantity: number;
  unitPriceCents: number;
  productId: number | null;
  facetValueIds: number[];
}

export interface PricingInput {
  customerId: number | null;
  lines: PricingLineInput[];
  shippingCents: number;
  taxRate: number;
  couponCodes: string[];
}

export interface PricedLine extends PricingLineInput {
  discountCents: number;
  totalCents: number;
}

export interface AppliedPromotion {
  id: number;
  name: string;
  code: string;
  actionType: PromotionActionType;
  discountCents: number;
  freeShipping: boolean;
  skus: string[];
}

export interface RejectedPromotion {
  code: string;
  reason: string;
}

export interface PricingResult {
  lines: PricedLine[];
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
  promotions: AppliedPromotion[];
  rejected: RejectedPromotion[];
}

interface PromotionRow {
  id: number;
  name: string;
  code: string;
  enabled: boolean;
  coupon_required: boolean;
  discount_type: string;
  discount_value: number;
  applies_to: string;
  starts_at: Date | string | null;
  ends_at: Date | string | null;
  usage_limit: number | null;
  usage_count: number;
  priority: number;
}

interface ConditionRow {
  promotion_id: number;
  type: PromotionConditionType;
  config: string;
}

interface ActionRow {
  promotion_id: number;
  type: PromotionActionType;
  value: number;
}

function parseConfig(raw: string): Record<string, unknown> {
  try {
    return JSON.parse(raw || '{}') as Record<string, unknown>;
  } catch {
    return {};
  }
}

function asNumbers(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => Number(item)).filter((item) => Number.isFinite(item));
}

/** Splits `total` across weights so the parts always add up to the total. */
function allocate(total: number, weights: number[]): number[] {
  const sum = weights.reduce((acc, weight) => acc + weight, 0);
  if (sum <= 0 || total <= 0) return weights.map(() => 0);
  const parts = weights.map((weight) => Math.floor((total * weight) / sum));
  let remainder = total - parts.reduce((acc, part) => acc + part, 0);
  let index = 0;
  while (remainder > 0 && parts.length > 0) {
    parts[index % parts.length] += 1;
    remainder -= 1;
    index += 1;
  }
  return parts;
}

/**
 * Single place where order money is calculated. Promotions are evaluated in
 * priority order, each discount is allocated to lines, and the result explains
 * both the applied and the rejected promotions.
 */
@Injectable()
export class PricingService {
  constructor(private readonly db: DbService) {}

  async price(input: PricingInput): Promise<PricingResult> {
    const subtotalCents = input.lines.reduce(
      (sum, line) => sum + line.unitPriceCents * line.quantity,
      0,
    );

    const [promotionRows, conditionRows, actionRows, groupIds] = await Promise.all([
      this.db.query<PromotionRow>(
        `SELECT id, name, code, enabled, coupon_required, discount_type, discount_value,
                applies_to, starts_at, ends_at, usage_limit, usage_count, priority
         FROM promotion WHERE enabled = true
         ORDER BY priority DESC, id ASC`,
      ),
      this.db.query<ConditionRow>('SELECT promotion_id, type, config FROM promotion_condition'),
      this.db.query<ActionRow>('SELECT promotion_id, type, value FROM promotion_action'),
      input.customerId
        ? this.db.query<{ group_id: number }>(
            'SELECT group_id FROM customer_group_member WHERE customer_id = $1',
            [input.customerId],
          )
        : Promise.resolve([]),
    ]);

    const conditionsByPromotion = new Map<number, ConditionRow[]>();
    for (const row of conditionRows) {
      const list = conditionsByPromotion.get(num(row.promotion_id)) ?? [];
      list.push(row);
      conditionsByPromotion.set(num(row.promotion_id), list);
    }
    const actionsByPromotion = new Map<number, ActionRow[]>();
    for (const row of actionRows) {
      const list = actionsByPromotion.get(num(row.promotion_id)) ?? [];
      list.push(row);
      actionsByPromotion.set(num(row.promotion_id), list);
    }
    const customerGroups = new Set(groupIds.map((row) => num(row.group_id)));
    const coupons = new Set(input.couponCodes.map((code) => code.trim().toUpperCase()).filter(Boolean));

    const lineDiscounts = input.lines.map(() => 0);
    const applied: AppliedPromotion[] = [];
    const rejected: RejectedPromotion[] = [];
    let shippingCents = input.shippingCents;
    const now = Date.now();

    for (const promotion of promotionRows) {
      const code = String(promotion.code);
      if (promotion.starts_at && new Date(String(promotion.starts_at)).getTime() > now) {
        if (coupons.has(code.toUpperCase())) rejected.push({ code, reason: 'Not started yet' });
        continue;
      }
      if (promotion.ends_at && new Date(String(promotion.ends_at)).getTime() < now) {
        if (coupons.has(code.toUpperCase())) rejected.push({ code, reason: 'Expired' });
        continue;
      }
      if (promotion.usage_limit && num(promotion.usage_count) >= num(promotion.usage_limit)) {
        if (coupons.has(code.toUpperCase())) rejected.push({ code, reason: 'Usage limit reached' });
        continue;
      }
      if (promotion.coupon_required && !coupons.has(code.toUpperCase())) {
        continue;
      }

      const conditions = conditionsByPromotion.get(num(promotion.id)) ?? [];
      const failure = this.checkConditions(conditions, {
        subtotalCents,
        lines: input.lines,
        customerGroups,
      });
      if (failure) {
        if (coupons.has(code.toUpperCase())) rejected.push({ code, reason: failure });
        continue;
      }

      const actions = actionsByPromotion.get(num(promotion.id)) ?? [];
      const result = this.applyActions(promotion, actions, input.lines, subtotalCents, shippingCents);
      if (result.discountCents <= 0 && !result.freeShipping) {
        if (coupons.has(code.toUpperCase())) {
          rejected.push({ code, reason: 'No eligible items for this promotion' });
        }
        continue;
      }

      if (result.freeShipping) shippingCents = 0;
      for (let index = 0; index < input.lines.length; index += 1) {
        lineDiscounts[index] += result.lineDiscounts[index];
      }
      applied.push({
        id: num(promotion.id),
        name: String(promotion.name),
        code,
        actionType: result.actionType,
        discountCents: result.discountCents,
        freeShipping: result.freeShipping,
        skus: result.skus,
      });
    }

    // Never discount more than the goods are worth.
    let remaining = subtotalCents;
    for (let index = 0; index < lineDiscounts.length; index += 1) {
      const capped = Math.min(lineDiscounts[index], remaining);
      lineDiscounts[index] = capped;
      remaining -= capped;
    }

    const lines: PricedLine[] = input.lines.map((line, index) => ({
      ...line,
      discountCents: lineDiscounts[index],
      totalCents: line.unitPriceCents * line.quantity - lineDiscounts[index],
    }));
    const discountCents = lineDiscounts.reduce((sum, value) => sum + value, 0);
    const taxable = Math.max(0, subtotalCents - discountCents);
    const taxCents = Math.round((taxable * input.taxRate) / 100);

    return {
      lines,
      subtotalCents,
      discountCents,
      shippingCents,
      taxCents,
      totalCents: taxable + shippingCents + taxCents,
      promotions: applied,
      rejected,
    };
  }

  private checkConditions(
    conditions: ConditionRow[],
    context: {
      subtotalCents: number;
      lines: PricingLineInput[];
      customerGroups: Set<number>;
    },
  ): string | null {
    for (const condition of conditions) {
      const config = parseConfig(condition.config);
      switch (condition.type) {
        case 'min_amount': {
          const minimum = num(config.amountCents);
          if (context.subtotalCents < minimum) {
            return `Order subtotal is below ${minimum / 100}`;
          }
          break;
        }
        case 'contains_product': {
          const skus = Array.isArray(config.skus) ? config.skus.map(String) : [];
          const productIds = asNumbers(config.productIds);
          const matches = context.lines.some(
            (line) =>
              (skus.length > 0 && skus.includes(line.sku)) ||
              (productIds.length > 0 && line.productId !== null && productIds.includes(line.productId)),
          );
          if (!matches) return 'Order does not contain an eligible product';
          break;
        }
        case 'customer_group': {
          const groupIds = asNumbers(config.groupIds);
          if (groupIds.length > 0 && !groupIds.some((id) => context.customerGroups.has(id))) {
            return 'Customer is not in the required group';
          }
          break;
        }
        case 'facet': {
          const facetValueIds = asNumbers(config.facetValueIds);
          const matches = context.lines.some((line) =>
            line.facetValueIds.some((id) => facetValueIds.includes(id)),
          );
          if (facetValueIds.length > 0 && !matches) return 'Order does not contain a matching facet';
          break;
        }
        default:
          return 'Unsupported promotion condition';
      }
    }
    return null;
  }

  private applyActions(
    promotion: PromotionRow,
    actions: ActionRow[],
    lines: PricingLineInput[],
    subtotalCents: number,
    shippingCents: number,
  ): {
    actionType: PromotionActionType;
    discountCents: number;
    freeShipping: boolean;
    lineDiscounts: number[];
    skus: string[];
  } {
    const lineDiscounts = lines.map(() => 0);

    // Legacy promotions created before the condition/action tables only carry
    // `discount_type`, `discount_value` and `applies_to`.
    const actionType = (actions[0]?.type ??
      (promotion.discount_type === 'percentage' ? 'order_percentage' : 'order_fixed')) as PromotionActionType;
    const value = actions[0] ? num(actions[0].value) : num(promotion.discount_value);

    if (actionType === 'free_shipping') {
      return { actionType, discountCents: 0, freeShipping: shippingCents > 0, lineDiscounts, skus: [] };
    }

    if (actionType === 'line_fixed') {
      const targetIndexes = lines.map((_, index) => index);
      const skus: string[] = [];
      for (const index of targetIndexes) {
        const line = lines[index];
        lineDiscounts[index] = Math.min(value * line.quantity, line.unitPriceCents * line.quantity);
        if (lineDiscounts[index] > 0) skus.push(line.sku);
      }
      return {
        actionType,
        discountCents: lineDiscounts.reduce((sum, item) => sum + item, 0),
        freeShipping: false,
        lineDiscounts,
        skus,
      };
    }

    const raw =
      actionType === 'order_percentage'
        ? Math.round((subtotalCents * value) / 100)
        : value;
    const discountCents = Math.min(raw, subtotalCents);
    const weights = lines.map((line) => line.unitPriceCents * line.quantity);
    const parts = allocate(discountCents, weights);
    for (let index = 0; index < parts.length; index += 1) lineDiscounts[index] = parts[index];
    return {
      actionType,
      discountCents,
      freeShipping: false,
      lineDiscounts,
      skus: lines.map((line) => line.sku),
    };
  }
}
