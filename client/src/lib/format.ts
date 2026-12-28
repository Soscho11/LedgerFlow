import type { FeePayer, LineItem } from '../types';

export function formatMoney(cents: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format((cents || 0) / 100);
}

export function formatMoneyCompact(cents: number, currency = 'USD'): string {
  const value = (cents || 0) / 100;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: value % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatDate(isoOrDate: string | null | undefined): string {
  if (!isoOrDate) return '—';
  const d = new Date(isoOrDate.length === 10 ? `${isoOrDate}T00:00:00Z` : isoOrDate);
  if (Number.isNaN(d.getTime())) return isoOrDate;
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function timeAgo(iso: string): string {
  const diffSec = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export function previewCommission(
  items: LineItem[],
  discountCents: number,
  taxPercent: number,
  feePayer: FeePayer,
  percentRate: number,
  fixedFeeCents: number
) {
  const subtotalCents = items.reduce((s, item) => s + Math.round(item.quantity * item.unitPriceCents), 0);
  const clampedDiscount = Math.max(0, Math.min(Math.round(discountCents || 0), subtotalCents));
  const taxableBase = Math.max(0, subtotalCents - clampedDiscount);
  const taxCents = Math.round((taxableBase * Math.max(0, Math.min(taxPercent || 0, 50))) / 100);
  const totalCents = taxableBase + taxCents;

  if (totalCents <= 0) {
    return {
      subtotalCents,
      discountCents: clampedDiscount,
      taxCents,
      totalCents: 0,
      platformFeeCents: 0,
      clientTotalCents: 0,
      netPayoutCents: 0,
    };
  }

  const rate = percentRate / 100;
  if (feePayer === 'client') {
    const grossCharge = Math.round((totalCents + fixedFeeCents) / (1 - rate));
    const platformFeeCents = Math.max(0, grossCharge - totalCents);
    return {
      subtotalCents,
      discountCents: clampedDiscount,
      taxCents,
      totalCents,
      platformFeeCents,
      clientTotalCents: totalCents + platformFeeCents,
      netPayoutCents: totalCents,
    };
  }

  const platformFeeCents = Math.min(totalCents, Math.round(totalCents * rate) + fixedFeeCents);
  return {
    subtotalCents,
    discountCents: clampedDiscount,
    taxCents,
    totalCents,
    platformFeeCents,
    clientTotalCents: totalCents,
    netPayoutCents: totalCents - platformFeeCents,
  };
}
