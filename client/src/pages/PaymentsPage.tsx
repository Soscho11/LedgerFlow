import { useEffect, useState } from 'react';
import { Download, Loader2, DollarSign, Percent, Wallet, CheckCircle2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatMoney, formatDate } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { StatCard } from '../components/StatCard';
import { StatusBadge } from '../components/StatusBadge';
import type { Payment } from '../types';

interface PaymentsRes {
  summary: {
    totalGrossCents: number;
    totalFeesCents: number;
    totalNetCents: number;
    pendingPayoutCents: number;
    settledPayoutCents: number;
  };
  payments: Payment[];
}

export function PaymentsPage() {
  const { user } = useAuth();
  const [data, setData] = useState<PaymentsRes | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<PaymentsRes>('/api/payments')
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  const csvCell = (value: string | number) => {
    const str = String(value ?? '');
    // Defend against CSV formula injection in spreadsheet apps (Excel/Sheets)
    const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${neutralized.replace(/"/g, '""')}"`;
  };

  const exportCsv = () => {
    if (!data) return;
    const headers = ['Date', 'Reference', 'Invoice', 'Client', 'Method', 'Gross', 'Platform Fee', 'Net Payout', 'Fee Payer', 'Payout Status'];
    const rows = data.payments.map((p) => [
      csvCell(p.createdAt.slice(0, 10)),
      csvCell(p.providerRef),
      csvCell(p.invoiceNumber),
      csvCell(p.clientCompany || p.clientName),
      csvCell(p.paymentMethod),
      (p.grossAmountCents / 100).toFixed(2),
      (p.platformFeeCents / 100).toFixed(2),
      (p.netPayoutCents / 100).toFixed(2),
      csvCell(p.feePayer),
      csvCell(p.payoutStatus),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ledgerflow-payments-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading || !data) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-brand-600" />
      </div>
    );
  }

  const currency = user?.defaultCurrency || 'USD';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Payments & Payouts</h1>
          <p className="mt-1 text-sm text-slate-500">
            Full ledger of collected payments, commissions, and bank payout settlements.
          </p>
        </div>
        <button
          type="button"
          onClick={exportCsv}
          disabled={data.payments.length === 0}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
        >
          <Download className="h-4 w-4" />
          Export CSV
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Gross Processed"
          value={formatMoney(data.summary.totalGrossCents, currency)}
          icon={<DollarSign className="h-4 w-4" />}
        />
        <StatCard
          label="Platform Fees"
          value={formatMoney(data.summary.totalFeesCents, currency)}
          icon={<Percent className="h-4 w-4" />}
          accent="amber"
        />
        <StatCard
          label="Pending Payout"
          value={formatMoney(data.summary.pendingPayoutCents, currency)}
          icon={<Wallet className="h-4 w-4" />}
          accent="teal"
        />
        <StatCard
          label="Settled to Bank"
          value={formatMoney(data.summary.settledPayoutCents, currency)}
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-5 py-3">Date / Ref</th>
                <th className="px-5 py-3">Invoice</th>
                <th className="px-5 py-3">Method</th>
                <th className="px-5 py-3 text-right">Gross</th>
                <th className="px-5 py-3 text-right">Commission</th>
                <th className="px-5 py-3 text-right">Net Payout</th>
                <th className="px-5 py-3">Payout Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.payments.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-sm text-slate-400">
                    No payments recorded yet.
                  </td>
                </tr>
              ) : (
                data.payments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-slate-900">{formatDate(p.createdAt)}</p>
                      <p className="font-mono text-[11px] text-slate-400">{p.providerRef}</p>
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900">{p.invoiceNumber}</p>
                      <p className="text-xs text-slate-500">{p.clientCompany || p.clientName}</p>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">{p.paymentMethod}</td>
                    <td className="px-5 py-3.5 text-right text-slate-700 tabular-nums">
                      {formatMoney(p.grossAmountCents, currency)}
                    </td>
                    <td className="px-5 py-3.5 text-right text-xs text-brand-700 tabular-nums">
                      -{formatMoney(p.platformFeeCents, currency)}
                    </td>
                    <td className="px-5 py-3.5 text-right font-semibold text-emerald-700 tabular-nums">
                      {formatMoney(p.netPayoutCents, currency)}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={p.payoutStatus} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
