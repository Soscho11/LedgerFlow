export type FeePayer = 'client' | 'merchant';

export interface User {
  id: string;
  email: string;
  name: string;
  businessName: string;
  role: 'merchant' | 'admin';
  tier: 'standard' | 'growth' | 'pro';
  tierLabel: string;
  feePercent: number;
  feeFixedCents: number;
  defaultCurrency: 'USD' | 'EUR' | 'GBP' | 'CAD' | 'AUD';
  invoicePrefix: string;
  defaultFeePayer: FeePayer;
  brandColor: string;
  createdAt: string;
}

export interface FeeTier {
  id: 'standard' | 'growth' | 'pro';
  label: string;
  percentRate: number;
  fixedFeeCents: number;
  minMonthlyVolumeCents: number;
  description: string;
  updatedAt?: string;
}

export interface LineItem {
  description: string;
  quantity: number;
  unitPriceCents: number;
}

export interface Client {
  id: string;
  name: string;
  email: string;
  company: string;
  phone: string;
  address: string;
  notes: string;
  totalPaidCents: number;
  totalOpenCents: number;
  invoiceCount: number;
  createdAt: string;
}

export interface Proposal {
  id: string;
  clientId: string;
  clientName: string;
  clientEmail: string;
  clientCompany: string;
  number: string;
  title: string;
  summary: string;
  scope: string;
  items: LineItem[];
  subtotalCents: number;
  depositPercent: number;
  taxPercent: number;
  totalCents: number;
  status: 'draft' | 'sent' | 'accepted' | 'declined';
  portalToken: string;
  validUntil: string;
  signatureName: string | null;
  signatureDate: string | null;
  convertedInvoiceId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Invoice {
  id: string;
  clientId: string;
  clientName: string;
  clientEmail: string;
  clientCompany: string;
  proposalId: string | null;
  number: string;
  title: string;
  items: LineItem[];
  subtotalCents: number;
  discountCents: number;
  taxPercent: number;
  taxCents: number;
  totalCents: number;
  feePayer: FeePayer;
  feePercent: number;
  feeFixedCents: number;
  platformFeeCents: number;
  clientTotalCents: number;
  netPayoutCents: number;
  status: 'draft' | 'sent' | 'paid' | 'overdue';
  dueDate: string;
  notes: string;
  portalToken: string;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Payment {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  invoiceTitle: string;
  clientName: string;
  clientCompany: string;
  provider: string;
  providerRef: string;
  paymentMethod: string;
  grossAmountCents: number;
  platformFeeCents: number;
  netPayoutCents: number;
  feePayer: FeePayer;
  status: 'succeeded' | 'refunded';
  payoutStatus: 'pending' | 'paid_out';
  createdAt: string;
  paidOutAt: string | null;
}

export interface ActivityItem {
  id: string;
  type: string;
  message: string;
  entityType: string | null;
  entityId: string | null;
  createdAt: string;
}
