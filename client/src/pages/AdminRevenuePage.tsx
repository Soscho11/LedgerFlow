import { useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import {
  DollarSign,
  TrendingUp,
  Percent,
  Users,
  CheckCircle2,
  Loader2,
  Save,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatMoney, formatDate } from '../lib/format';
import { StatCard } from '../components/StatCard';
import type { FeeTier } from '../types';

interface AdminOverview {
  stats: {
    totalGmvCents: number;
    platformRevenueCents: number;
    totalMerchantPayoutsCents: number;
    pendingPayoutsCents: number;
    totalTransactions: number;
    merchantCount: number;
    effectiveTakeRate: number;
  };
  chart: Array<{ month: string; gmv: number; revenue: number }>;
  tiers: FeeTier[];
  merchants: Array<{
    id: string;
    name: string;
    email: string;
    businessName: string;
    tier: 'standard' | 'growth' | 'pro';
    gmvCents: number;
    feeGeneratedCents: number;
    txCount: number;
    createdAt: string;
  }>;
  pendingPayouts: Array<{
    id: string;
    providerRef: string;
    netPayoutCents: number;
    platformFeeCents: number;
    businessName: string;
    invoiceNumber: string;
    createdAt: string;
  }>;
  securityLogs: Array<{
    id: string;
    event: string;
    severity: 'info' | 'warning' | 'critical';
    details: string;
    ip: string;
    createdAt: string;
  }>;
}

export function AdminRevenuePage() {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tierDrafts, setTierDrafts] = useState<Record<string, { percentRate: string; fixedFeeDollars: string }>>({});
  const [savingTier, setSavingTier] = useState<string | null>(null);

  const load = async () => {
    try {
      const res = await apiRequest<AdminOverview>('/api/admin/overview');
      setData(res);
      const drafts: Record<string, { percentRate: string; fixedFeeDollars: string }> = {};
      for (const t of res.tiers) {
        drafts[t.id] = {
          percentRate: String(t.percentRate),
          fixedFeeDollars: (t.fixedFeeCents / 100).toFixed(2),
        };
      }
      setTierDrafts(drafts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin metrics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const saveTier = async (tierId: string) => {
    const d = tierDrafts[tierId];
    if (!d) return;
    setSavingTier(tierId);
    try {
      await apiRequest(`/api/admin/tiers/${tierId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          percentRate: Number(d.percentRate),
          fixedFeeCents: Math.round(Number(d.fixedFeeDollars) * 100),
        }),
      });
      await load();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to update tier');
    } finally {
      setSavingTier(null);
    }
  };

  const updateMerchantTier = async (merchantId: string, tier: 'standard' | 'growth' | 'pro') => {
    await apiRequest(`/api/admin/merchants/${merchantId}/tier`, {
      method: 'PATCH',
      body: JSON.stringify({ tier }),
    });
    await load();
  };

  const releasePayout = async (paymentId: string) => {
    await apiRequest(`/api/admin/payouts/${paymentId}/release`, { method: 'POST' });
    await load();
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-brand-600" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
        {error || 'Platform administrator access required.'}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <span className="inline-block rounded bg-slate-900 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
          Platform Owner Console
        </span>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
          Platform Revenue & Commission Engine
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Monitor GMV, adjust live commission tiers, manage merchants, and release bank payouts.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Platform Commission Earned"
          value={formatMoney(data.stats.platformRevenueCents)}
          subtext={`Across ${data.stats.totalTransactions} paid invoices`}
          icon={<TrendingUp className="h-4 w-4" />}
          accent="teal"
        />
        <StatCard
          label="Total Processed GMV"
          value={formatMoney(data.stats.totalGmvCents)}
          subtext="Gross volume across all studios"
          icon={<DollarSign className="h-4 w-4" />}
        />
        <StatCard
          label="Effective Take Rate"
          value={`${data.stats.effectiveTakeRate}%`}
          subtext="Blended commission margin"
          icon={<Percent className="h-4 w-4" />}
          accent="amber"
        />
        <StatCard
          label="Active Merchants"
          value={String(data.stats.merchantCount)}
          subtext={`${formatMoney(data.stats.pendingPayoutsCents)} payouts queued`}
          icon={<Users className="h-4 w-4" />}
        />
      </div>

      {/* Chart + Live Fee Tier Editor */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
          <h2 className="text-base font-semibold text-slate-900">Monthly GMV vs Commission Revenue</h2>
          <p className="text-xs text-slate-500">Live platform commission revenue generated each month</p>
          <div className="mt-4 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.chart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 12, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `$${v}`}
                />
                <Tooltip
                  formatter={(v: number, name: string) => [
                    `$${v.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
                    name === 'revenue' ? 'Commission Earned' : 'Total GMV',
                  ]}
                />
                <Bar dataKey="gmv" fill="#cbd5e1" radius={[6, 6, 0, 0]} />
                <Bar dataKey="revenue" fill="#0d9488" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Live Fee Tier Configurator */}
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">Live Commission Rates</h2>
          <p className="text-xs text-slate-500">Updates apply immediately to pricing & new invoices.</p>
          <div className="mt-4 space-y-4">
            {data.tiers.map((t) => {
              const draft = tierDrafts[t.id] || { percentRate: String(t.percentRate), fixedFeeDollars: '0.30' };
              return (
                <div key={t.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-xs font-bold text-slate-900">{t.label}</p>
                  <div className="mt-2.5 flex items-end gap-2">
                    <div className="flex-1">
                      <label className="text-[10px] font-semibold uppercase text-slate-500">Rate %</label>
                      <input
                        type="number"
                        step="0.1"
                        value={draft.percentRate}
                        onChange={(e) =>
                          setTierDrafts({
                            ...tierDrafts,
                            [t.id]: { ...draft, percentRate: e.target.value },
                          })
                        }
                        className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs tabular-nums"
                      />
                    </div>
                    <div className="flex-1">
                      <label className="text-[10px] font-semibold uppercase text-slate-500">Fixed $</label>
                      <input
                        type="number"
                        step="0.05"
                        value={draft.fixedFeeDollars}
                        onChange={(e) =>
                          setTierDrafts({
                            ...tierDrafts,
                            [t.id]: { ...draft, fixedFeeDollars: e.target.value },
                          })
                        }
                        className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs tabular-nums"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={savingTier === t.id}
                      onClick={() => void saveTier(t.id)}
                      className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                    >
                      <Save className="h-3.5 w-3.5" />
                      Save
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Pending Payout Queue */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">Pending Merchant Payout Queue</h2>
          <p className="text-xs text-slate-500">Release settled net funds after platform commission deduction.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">Merchant</th>
                <th className="px-5 py-3">Invoice</th>
                <th className="px-5 py-3">Captured</th>
                <th className="px-5 py-3 text-right">Fee Kept</th>
                <th className="px-5 py-3 text-right">Net Payout</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.pendingPayouts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-sm text-slate-400">
                    All payouts have been settled.
                  </td>
                </tr>
              ) : (
                data.pendingPayouts.map((p) => (
                  <tr key={p.id}>
                    <td className="px-5 py-3.5 font-semibold text-slate-900">{p.businessName}</td>
                    <td className="px-5 py-3.5 text-slate-600">{p.invoiceNumber}</td>
                    <td className="px-5 py-3.5 text-xs text-slate-500">{formatDate(p.createdAt)}</td>
                    <td className="px-5 py-3.5 text-right text-xs font-medium text-brand-700 tabular-nums">
                      +{formatMoney(p.platformFeeCents)}
                    </td>
                    <td className="px-5 py-3.5 text-right font-semibold text-slate-900 tabular-nums">
                      {formatMoney(p.netPayoutCents)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => void releasePayout(p.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Release Payout
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Merchants Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">Merchants & Fee Tiers</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">Business</th>
                <th className="px-5 py-3">Tier</th>
                <th className="px-5 py-3 text-right">Transactions</th>
                <th className="px-5 py-3 text-right">GMV</th>
                <th className="px-5 py-3 text-right">Commission Earned</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.merchants.map((m) => (
                <tr key={m.id}>
                  <td className="px-5 py-3.5">
                    <p className="font-semibold text-slate-900">{m.businessName}</p>
                    <p className="text-xs text-slate-500">{m.name} · {m.email}</p>
                  </td>
                  <td className="px-5 py-3.5">
                    <select
                      value={m.tier}
                      onChange={(e) => void updateMerchantTier(m.id, e.target.value as 'standard' | 'growth' | 'pro')}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium capitalize"
                    >
                      <option value="standard">Standard</option>
                      <option value="growth">Growth</option>
                      <option value="pro">Pro</option>
                    </select>
                  </td>
                  <td className="px-5 py-3.5 text-right text-slate-600 tabular-nums">{m.txCount}</td>
                  <td className="px-5 py-3.5 text-right text-slate-900 tabular-nums">
                    {formatMoney(m.gmvCents)}
                  </td>
                  <td className="px-5 py-3.5 text-right font-semibold text-emerald-700 tabular-nums">
                    {formatMoney(m.feeGeneratedCents)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live Security Audit Log */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">Security Audit Log</h2>
          <p className="text-xs text-slate-500">Real-time record of sign-ins, lockouts, password changes, fee edits, and payouts.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-2.5">Time</th>
                <th className="px-5 py-2.5">Severity</th>
                <th className="px-5 py-2.5">Event</th>
                <th className="px-5 py-2.5">Details</th>
                <th className="px-5 py-2.5">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.securityLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-slate-400">
                    No security events logged yet.
                  </td>
                </tr>
              ) : (
                data.securityLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/50">
                    <td className="whitespace-nowrap px-5 py-2.5 text-slate-500 tabular-nums">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="px-5 py-2.5">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          log.severity === 'critical'
                            ? 'bg-rose-100 text-rose-700'
                            : log.severity === 'warning'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {log.severity}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-5 py-2.5 font-mono font-medium text-slate-800">
                      {log.event}
                    </td>
                    <td className="px-5 py-2.5 text-slate-600">{log.details}</td>
                    <td className="whitespace-nowrap px-5 py-2.5 font-mono text-slate-400">
                      {log.ip || '—'}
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
