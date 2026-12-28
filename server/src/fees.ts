export type FeePayer = 'client' | 'merchant';

export interface FeeRule {
  percentRate: number; // e.g. 2.9 means 2.9%
  fixedFeeCents: number; // e.g. 30 means $0.30
}

export interface FeeBreakdown {
  subtotalCents: number;
  discountCents: number;
  taxPercent: number;
  taxCents: number;
  totalCents: number; // Invoice face value (after discount + tax)
  feePayer: FeePayer;
  feePercent: number;
  feeFixedCents: number;
  platformFeeCents: number; // Commission earned by platform
  clientTotalCents: number; // Amount actually charged to client
  netPayoutCents: number; // Amount settled to merchant
}

export interface LineItemInput {
  description: string;
  quantity: number;
  unitPriceCents: number;
}

export function calculateCommission(
  items: LineItemInput[],
  discountCents: number,
  taxPercent: number,
  feePayer: FeePayer,
  rule: FeeRule
): FeeBreakdown {
  const subtotalCents = items.reduce(
    (sum, item) => sum + Math.round(item.quantity * item.unitPriceCents),
    0
  );
  const clampedDiscount = Math.max(0, Math.min(Math.round(discountCents || 0), subtotalCents));
  const taxableBase = Math.max(0, subtotalCents - clampedDiscount);
  const safeTaxPercent = Math.max(0, Math.min(taxPercent || 0, 50));
  const taxCents = Math.round((taxableBase * safeTaxPercent) / 100);
  const totalCents = taxableBase + taxCents;

  if (totalCents <= 0) {
    return {
      subtotalCents,
      discountCents: clampedDiscount,
      taxPercent: safeTaxPercent,
      taxCents,
      totalCents: 0,
      feePayer,
      feePercent: rule.percentRate,
      feeFixedCents: rule.fixedFeeCents,
      platformFeeCents: 0,
      clientTotalCents: 0,
      netPayoutCents: 0,
    };
  }

  const rate = rule.percentRate / 100;

  if (feePayer === 'client') {
    // Gross up so that after platform takes rate% + fixed fee, merchant nets ~100% of invoice face value
    const grossCharge = Math.round((totalCents + rule.fixedFeeCents) / (1 - rate));
    const platformFeeCents = Math.max(0, grossCharge - totalCents);
    return {
      subtotalCents,
      discountCents: clampedDiscount,
      taxPercent: safeTaxPercent,
      taxCents,
      totalCents,
      feePayer,
      feePercent: rule.percentRate,
      feeFixedCents: rule.fixedFeeCents,
      platformFeeCents,
      clientTotalCents: totalCents + platformFeeCents,
      netPayoutCents: totalCents,
    };
  }

  // Merchant absorbs platform commission from invoice face value
  const platformFeeCents = Math.min(
    totalCents,
    Math.round(totalCents * rate) + rule.fixedFeeCents
  );
  return {
    subtotalCents,
    discountCents: clampedDiscount,
    taxPercent: safeTaxPercent,
    taxCents,
    totalCents,
    feePayer,
    feePercent: rule.percentRate,
    feeFixedCents: rule.fixedFeeCents,
    platformFeeCents,
    clientTotalCents: totalCents,
    netPayoutCents: totalCents - platformFeeCents,
  };
}
