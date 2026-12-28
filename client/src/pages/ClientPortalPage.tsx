import { useEffect, useState, type FormEvent } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  CreditCard,
  Building,
  Smartphone,
  ShieldCheck,
  Printer,
  FileSignature,
  Loader2,
  ArrowRight,
  Lock,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatMoney, formatDate } from '../lib/format';
import { StatusBadge } from '../components/StatusBadge';
import type { FeePayer, LineItem } from '../types';

interface PortalInvoice {
  id: string;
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
  status: string;
  dueDate: string;
  notes: string;
  paidAt: string | null;
  createdAt: string;
  currency: string;
  brandColor: string;
  merchantName: string;
  merchantBusiness: string;
  merchantEmail: string;
  clientName: string;
  clientEmail: string;
  clientCompany: string;
  clientAddress: string;
  receipt: {
    provider: string;
    providerRef: string;
    paymentMethod: string;
    paidAt: string;
  } | null;
}

interface PortalProposal {
  id: string;
  number: string;
  title: string;
  summary: string;
  scope: string;
  items: LineItem[];
  subtotalCents: number;
  depositPercent: number;
  taxPercent: number;
  totalCents: number;
  status: string;
  validUntil: string;
  signatureName: string | null;
  signatureDate: string | null;
  depositInvoiceToken: string | null;
  currency: string;
  brandColor: string;
  merchantName: string;
  merchantBusiness: string;
  merchantEmail: string;
  clientName: string;
  clientEmail: string;
  clientCompany: string;
  createdAt: string;
}

type PortalResponse =
  | { kind: 'invoice'; stripeLive: boolean; invoice: PortalInvoice }
  | { kind: 'proposal'; stripeLive: boolean; proposal: PortalProposal };

export function ClientPortalPage() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();

  const [data, setData] = useState<PortalResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Checkout state
  const [paymentMethod, setPaymentMethod] = useState<'card' | 'ach' | 'apple_pay'>('card');
  const [cardNumber, setCardNumber] = useState('4242 4242 4242 4242');
  const [cardExpiry, setCardExpiry] = useState('12/28');
  const [cardCvc, setCardCvc] = useState('424');
  const [paying, setPaying] = useState(false);

  // Proposal signature state
  const [signatureName, setSignatureName] = useState('');
  const [signing, setSigning] = useState(false);

  const load = async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<PortalResponse>(`/api/portal/${token}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Portal link not found');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [token]);

  const handlePay = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setPaying(true);
    setError('');
    try {
      const digits = cardNumber.replace(/\D/g, '');
      const cardLast4 = paymentMethod === 'card' && digits.length >= 4 ? digits.slice(-4) : undefined;
      await apiRequest(`/api/portal/${token}/pay`, {
        method: 'POST',
        body: JSON.stringify({ paymentMethod, cardLast4 }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment failed');
    } finally {
      setPaying(false);
    }
  };

  const handleAcceptProposal = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSigning(true);
    setError('');
    try {
      const res = await apiRequest<{ invoiceToken: string }>(`/api/portal/${token}/accept`, {
        method: 'POST',
        body: JSON.stringify({ signatureName }),
      });
      navigate(`/portal/${res.invoiceToken}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign proposal');
    } finally {
      setSigning(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <Loader2 className="h-7 w-7 animate-spin text-brand-600" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6 text-center">
        <h1 className="text-xl font-bold text-slate-900">Portal link unavailable</h1>
        <p className="mt-2 max-w-md text-sm text-slate-500">{error || 'This link may be expired or invalid.'}</p>
        <Link to="/" className="mt-5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white">
          Back to LedgerFlow
        </Link>
      </div>
    );
  }

  if (data.kind === 'proposal') {
    const p = data.proposal;
    const depositAmount = Math.round((p.totalCents * p.depositPercent) / 100);
    return (
      <div className="min-h-screen bg-slate-100 py-8 px-4">
        <div className="mx-auto max-w-4xl">
          <div className="no-print mb-4 flex items-center justify-between">
            <Link to="/" className="text-xs font-semibold text-slate-500 hover:text-slate-800">
              Powered by LedgerFlow
            </Link>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Printer className="h-3.5 w-3.5" /> Print / PDF
            </button>
          </div>

          <div className="print-card overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            {/* Accent Banner */}
            <div className="h-2" style={{ backgroundColor: p.brandColor || '#0d9488' }} />
            <div className="p-6 sm:p-10">
              <div className="flex flex-col justify-between gap-4 border-b border-slate-100 pb-6 sm:flex-row sm:items-start">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Proposal {p.number}
                  </p>
                  <h1 className="mt-1 text-2xl font-bold text-slate-900">{p.title}</h1>
                  <p className="mt-1 text-sm text-slate-500">
                    Prepared by <span className="font-medium text-slate-800">{p.merchantBusiness}</span> for{' '}
                    <span className="font-medium text-slate-800">{p.clientCompany || p.clientName}</span>
                  </p>
                </div>
                <div className="sm:text-right">
                  <StatusBadge status={p.status} />
                  <p className="mt-2 text-xs text-slate-500">Valid until {formatDate(p.validUntil)}</p>
                </div>
              </div>

              {p.summary && (
                <div className="mt-6">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Summary</h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-700">{p.summary}</p>
                </div>
              )}

              {p.scope && (
                <div className="mt-6">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Scope & Deliverables</h2>
                  <div className="mt-2 whitespace-pre-line rounded-xl border border-slate-100 bg-slate-50 p-4 text-sm leading-relaxed text-slate-700">
                    {p.scope}
                  </div>
                </div>
              )}

              {/* Pricing table */}
              <div className="mt-8">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Investment Breakdown</h2>
                <div className="mt-3 overflow-hidden rounded-xl border border-slate-200">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Description</th>
                        <th className="px-4 py-3 text-right">Qty</th>
                        <th className="px-4 py-3 text-right">Unit Price</th>
                        <th className="px-4 py-3 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {p.items.map((item, idx) => (
                        <tr key={idx}>
                          <td className="px-4 py-3 font-medium text-slate-800">{item.description}</td>
                          <td className="px-4 py-3 text-right text-slate-600 tabular-nums">{item.quantity}</td>
                          <td className="px-4 py-3 text-right text-slate-600 tabular-nums">
                            {formatMoney(item.unitPriceCents, p.currency)}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-slate-900 tabular-nums">
                            {formatMoney(Math.round(item.quantity * item.unitPriceCents), p.currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="mt-4 flex flex-col items-end space-y-1 text-sm tabular-nums">
                  <div className="flex w-64 justify-between">
                    <span className="text-slate-500">Total Investment</span>
                    <span className="text-lg font-bold text-slate-900">{formatMoney(p.totalCents, p.currency)}</span>
                  </div>
                  {p.depositPercent > 0 && (
                    <div className="flex w-64 justify-between text-brand-700">
                      <span>Booking Deposit ({p.depositPercent}%)</span>
                      <span className="font-semibold">{formatMoney(depositAmount, p.currency)}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Signature section */}
              <div className="no-print mt-8 rounded-2xl border border-slate-200 bg-slate-50 p-6">
                {p.status === 'accepted' ? (
                  <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                    <div className="flex items-start gap-3">
                      <CheckCircle2 className="mt-0.5 h-6 w-6 text-emerald-600" />
                      <div>
                        <p className="font-semibold text-slate-900">
                          Accepted & signed by {p.signatureName}
                        </p>
                        <p className="text-xs text-slate-500">Signed on {formatDate(p.signatureDate)}</p>
                      </div>
                    </div>
                    {p.depositInvoiceToken && (
                      <Link
                        to={`/portal/${p.depositInvoiceToken}`}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
                      >
                        View Deposit Invoice
                        <ArrowRight className="h-4 w-4" />
                      </Link>
                    )}
                  </div>
                ) : (
                  <form onSubmit={handleAcceptProposal} className="space-y-4">
                    <div className="flex items-center gap-2">
                      <FileSignature className="h-5 w-5 text-brand-700" />
                      <h3 className="text-base font-bold text-slate-900">Accept & E-Sign Proposal</h3>
                    </div>
                    <p className="text-xs text-slate-600">
                      By signing below, you approve the scope and will be taken straight to the{' '}
                      {p.depositPercent > 0 && p.depositPercent < 100
                        ? `${p.depositPercent}% booking deposit invoice (${formatMoney(depositAmount, p.currency)})`
                        : `full invoice (${formatMoney(p.totalCents, p.currency)})`}{' '}
                      to secure your start date.
                    </p>
                    {error && (
                      <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                        {error}
                      </div>
                    )}
                    <div className="flex flex-col gap-3 sm:flex-row">
                      <input
                        required
                        value={signatureName}
                        onChange={(e) => setSignatureName(e.target.value)}
                        placeholder={`Type your full name (e.g., ${p.clientName})`}
                        className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
                      />
                      <button
                        type="submit"
                        disabled={signing}
                        className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:opacity-60"
                      >
                        {signing ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Sign & Continue to Deposit'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Invoice Portal View
  const inv = data.invoice;
  const isPaid = inv.status === 'paid';

  return (
    <div className="min-h-screen bg-slate-100 py-8 px-4">
      <div className="mx-auto max-w-5xl">
        <div className="no-print mb-4 flex items-center justify-between">
          <Link to="/" className="text-xs font-semibold text-slate-500 hover:text-slate-800">
            Secured by LedgerFlow
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" /> Print / Receipt PDF
          </button>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left: Invoice Document */}
          <div className="print-card overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:col-span-7">
            <div className="h-2" style={{ backgroundColor: inv.brandColor || '#0d9488' }} />
            <div className="p-6 sm:p-8">
              <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-6">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Invoice {inv.number}
                  </p>
                  <h1 className="mt-1 text-xl font-bold text-slate-900">{inv.title}</h1>
                  <p className="mt-1 text-sm text-slate-600">{inv.merchantBusiness}</p>
                  <p className="text-xs text-slate-400">{inv.merchantEmail}</p>
                </div>
                <div className="text-right">
                  <StatusBadge status={inv.status} />
                  <p className="mt-2 text-xs text-slate-500">Due {formatDate(inv.dueDate)}</p>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-4 text-xs">
                <div>
                  <p className="font-semibold uppercase tracking-wider text-slate-400">Billed To</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    {inv.clientCompany || inv.clientName}
                  </p>
                  {inv.clientCompany && <p className="text-slate-600">{inv.clientName}</p>}
                  <p className="text-slate-500">{inv.clientEmail}</p>
                  {inv.clientAddress && <p className="mt-0.5 text-slate-500">{inv.clientAddress}</p>}
                </div>
                <div className="text-right">
                  <p className="font-semibold uppercase tracking-wider text-slate-400">Issued On</p>
                  <p className="mt-1 text-sm font-medium text-slate-800">{formatDate(inv.createdAt)}</p>
                  {inv.paidAt && (
                    <>
                      <p className="mt-3 font-semibold uppercase tracking-wider text-emerald-600">Paid On</p>
                      <p className="text-sm font-medium text-emerald-700">{formatDate(inv.paidAt)}</p>
                    </>
                  )}
                </div>
              </div>

              {/* Line items */}
              <div className="mt-7 overflow-hidden rounded-xl border border-slate-200">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Item</th>
                      <th className="px-4 py-2.5 text-right">Qty</th>
                      <th className="px-4 py-2.5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {inv.items.map((item, idx) => (
                      <tr key={idx}>
                        <td className="px-4 py-3 text-slate-800">
                          <p className="font-medium">{item.description}</p>
                          <p className="text-xs text-slate-400">
                            {formatMoney(item.unitPriceCents, inv.currency)} each
                          </p>
                        </td>
                        <td className="px-4 py-3 text-right text-slate-600 tabular-nums">{item.quantity}</td>
                        <td className="px-4 py-3 text-right font-semibold text-slate-900 tabular-nums">
                          {formatMoney(Math.round(item.quantity * item.unitPriceCents), inv.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Totals */}
              <div className="mt-5 space-y-2 text-sm tabular-nums">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span>{formatMoney(inv.subtotalCents, inv.currency)}</span>
                </div>
                {inv.discountCents > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Discount</span>
                    <span>-{formatMoney(inv.discountCents, inv.currency)}</span>
                  </div>
                )}
                {inv.taxCents > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>Tax ({inv.taxPercent}%)</span>
                    <span>{formatMoney(inv.taxCents, inv.currency)}</span>
                  </div>
                )}
                {inv.feePayer === 'client' && inv.platformFeeCents > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>
                      Online Processing Fee ({inv.feePercent}% + ${(inv.feeFixedCents / 100).toFixed(2)})
                    </span>
                    <span>{formatMoney(inv.platformFeeCents, inv.currency)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-slate-200 pt-3 text-lg font-bold text-slate-900">
                  <span>Total {isPaid ? 'Paid' : 'Due'}</span>
                  <span>{formatMoney(inv.clientTotalCents, inv.currency)}</span>
                </div>
              </div>

              {inv.notes && (
                <div className="mt-6 rounded-xl bg-slate-50 p-4 text-xs leading-relaxed text-slate-600">
                  {inv.notes}
                </div>
              )}
            </div>
          </div>

          {/* Right: Interactive Checkout or Paid Receipt */}
          <div className="no-print lg:col-span-5">
            {isPaid ? (
              <div className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                  <CheckCircle2 className="h-7 w-7" />
                </div>
                <h2 className="mt-4 text-xl font-bold text-slate-900">Payment Received</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Thank you! This invoice has been paid in full.
                </p>

                <div className="mt-6 space-y-3 rounded-xl border border-slate-100 bg-slate-50 p-4 text-xs tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Amount Paid</span>
                    <span className="font-bold text-slate-900">
                      {formatMoney(inv.clientTotalCents, inv.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Paid On</span>
                    <span className="font-medium text-slate-800">{formatDate(inv.paidAt)}</span>
                  </div>
                  {inv.receipt && (
                    <>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Method</span>
                        <span className="font-medium text-slate-800">{inv.receipt.paymentMethod}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Reference</span>
                        <span className="font-mono text-slate-600">{inv.receipt.providerRef}</span>
                      </div>
                    </>
                  )}
                </div>

                <div className="mt-5 flex items-center gap-2 text-xs text-slate-500">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  Official receipt archived in the LedgerFlow payment ledger.
                </div>
              </div>
            ) : (
              <form
                onSubmit={handlePay}
                className="sticky top-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
              >
                <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Amount to Pay
                    </p>
                    <p className="mt-0.5 text-3xl font-extrabold text-slate-950 tabular-nums">
                      {formatMoney(inv.clientTotalCents, inv.currency)}
                    </p>
                  </div>
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                    <Lock className="h-5 w-5" />
                  </div>
                </div>

                {!data.stripeLive && (
                  <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800">
                    <strong>Interactive Demo Checkout:</strong> No real card is charged. Submitting records a verified payment & platform commission in SQLite. Add <code>STRIPE_SECRET_KEY</code> to enable live Stripe.
                  </div>
                )}

                {error && (
                  <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                    {error}
                  </div>
                )}

                <div className="mt-5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Payment Method</p>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {[
                      { id: 'card' as const, label: 'Card', icon: CreditCard },
                      { id: 'ach' as const, label: 'ACH Bank', icon: Building },
                      { id: 'apple_pay' as const, label: 'Apple Pay', icon: Smartphone },
                    ].map((m) => {
                      const Icon = m.icon;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setPaymentMethod(m.id)}
                          className={`flex flex-col items-center gap-1 rounded-xl border p-2.5 text-xs font-semibold transition ${
                            paymentMethod === m.id
                              ? 'border-brand-600 bg-brand-50 text-brand-800'
                              : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {paymentMethod === 'card' && (
                  <div className="mt-4 space-y-3">
                    <div>
                      <label className="text-xs font-medium text-slate-600">Card Number</label>
                      <input
                        autoComplete="off"
                        value={cardNumber}
                        onChange={(e) => setCardNumber(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm outline-none focus:border-brand-600"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs font-medium text-slate-600">Expiry</label>
                        <input
                          autoComplete="off"
                          value={cardExpiry}
                          onChange={(e) => setCardExpiry(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm outline-none focus:border-brand-600"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-medium text-slate-600">CVC</label>
                        <input
                          autoComplete="off"
                          value={cardCvc}
                          onChange={(e) => setCardCvc(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm outline-none focus:border-brand-600"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {paymentMethod === 'ach' && (
                  <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
                    Connected Demo Bank: <strong>Chase Business Checking •••• 6789</strong>
                  </div>
                )}

                {paymentMethod === 'apple_pay' && (
                  <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
                    Express biometric authorization ready via <strong>Apple Pay</strong>.
                  </div>
                )}

                <button
                  type="submit"
                  disabled={paying}
                  className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
                >
                  {paying ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <>
                      Pay {formatMoney(inv.clientTotalCents, inv.currency)} securely
                    </>
                  )}
                </button>

                <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
                  <ShieldCheck className="h-3.5 w-3.5 text-brand-600" />
                  Instant receipt & automatic payout settlement
                </p>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
