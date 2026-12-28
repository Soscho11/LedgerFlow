import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import {
  DollarSign,
  Clock,
  FileSignature,
  Wallet,
  Plus,
  ExternalLink,
  ArrowRight,
  Loader2,
  Receipt,
  CreditCard,
  Users,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatMoney, formatDate, timeAgo } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { StatCard } from '../components/StatCard';
import { StatusBadge } from '../components/StatusBadge';
import type { ActivityItem } from '../types';

interface DashboardData {
  kpis: {
    netCollectedCents: number;
    grossCollectedCents: number;
    feesTotalCents: number;
    pendingCents: number;
    overdueCents: number;
    paidCount: number;
    openCount: number;
    overdueCount: number;
    totalProposals: number;
    acceptedProposals: number;
    sentProposals: number;
    pipelineCents: number;
    clientCount: number;
    pendingPayoutCents: number;
    winRate: number;
  };
  chart: Array<{ month: string; gross: number; net: number; fees: number }>;
  recentInvoices: Array<{
    id: string;
    number: string;
    title: string;
    totalCents: number;
    netPayoutCents: number;
    status: string;
    dueDate: string;
    portalToken: string;
    clientName: string;
    clientCompany: string;
  }>;
  recentActivity: ActivityItem[];
}

export function DashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<DashboardData>('/api/dashboard')
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-brand-600" />
      </div>
    );
  }

  const { kpis, chart, recentInvoices, recentActivity } = data;
  const currency = user?.defaultCurrency || 'USD';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Welcome back, {user?.name.split(' ')[0]}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {user?.businessName} · Active commission tier: {user?.feePercent}% + $
            {((user?.feeFixedCents || 0) / 100).toFixed(2)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link
            to="/app/proposals"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <FileSignature className="h-4 w-4" />
            New Proposal
          </Link>
          <Link
            to="/app/invoices"
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-brand-700"
          >
            <Plus className="h-4 w-4" />
            New Invoice
          </Link>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Net Collected"
          value={formatMoney(kpis.netCollectedCents, currency)}
          subtext={`${kpis.paidCount} paid invoice${kpis.paidCount === 1 ? '' : 's'} · ${formatMoney(kpis.feesTotalCents, currency)} total fees`}
          icon={<DollarSign className="h-4 w-4" />}
          accent="teal"
        />
        <StatCard
          label="Outstanding"
          value={formatMoney(kpis.pendingCents, currency)}
          subtext={
            kpis.overdueCount > 0
              ? `${kpis.openCount} open (${kpis.overdueCount} overdue)`
              : `${kpis.openCount} open awaiting payment`
          }
          icon={<Clock className="h-4 w-4" />}
          accent={kpis.overdueCount > 0 ? 'rose' : 'amber'}
        />
        <StatCard
          label="Pending Payout"
          value={formatMoney(kpis.pendingPayoutCents, currency)}
          subtext="Queued for next bank settlement"
          icon={<Wallet className="h-4 w-4" />}
        />
        <StatCard
          label="Proposal Pipeline"
          value={formatMoney(kpis.pipelineCents, currency)}
          subtext={`${kpis.winRate}% win rate across ${kpis.totalProposals} proposals`}
          icon={<FileSignature className="h-4 w-4" />}
        />
      </div>

      {/* Chart + Activity */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Collected Revenue (6 Months)</h2>
              <p className="text-xs text-slate-500">Gross charged vs net payout after platform commission</p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-brand-600" /> Net Payout
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-slate-300" /> Gross Charged
              </span>
            </div>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chart} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="netGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0d9488" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#0d9488" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 12, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `$${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
                />
                <Tooltip
                  formatter={(value: number, name: string) => [
                    `$${value.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
                    name === 'net' ? 'Net Payout' : 'Gross Charged',
                  ]}
                  contentStyle={{
                    borderRadius: 10,
                    border: '1px solid #e2e8f0',
                    boxShadow: '0 8px 24px rgba(15,23,42,0.08)',
                    fontSize: 12,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="gross"
                  stroke="#cbd5e1"
                  strokeWidth={2}
                  fill="transparent"
                />
                <Area
                  type="monotone"
                  dataKey="net"
                  stroke="#0d9488"
                  strokeWidth={2.5}
                  fill="url(#netGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Activity */}
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">Recent Activity</h2>
          <p className="text-xs text-slate-500">Live ledger & client actions</p>
          <div className="mt-4 space-y-4">
            {recentActivity.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-400">No activity yet.</p>
            ) : (
              recentActivity.map((item) => {
                const Icon =
                  item.type === 'payment'
                    ? CreditCard
                    : item.type === 'invoice'
                    ? Receipt
                    : item.type === 'client'
                    ? Users
                    : FileSignature;
                return (
                  <div key={item.id} className="flex items-start gap-3">
                    <div
                      className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                        item.type === 'payment'
                          ? 'bg-emerald-50 text-emerald-600'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs leading-relaxed text-slate-800">{item.message}</p>
                      <p className="mt-0.5 text-[11px] text-slate-400">{timeAgo(item.createdAt)}</p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Recent Invoices */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">Recent Invoices</h2>
          <Link
            to="/app/invoices"
            className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-800"
          >
            View all
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-5 py-3">Invoice</th>
                <th className="px-5 py-3">Client</th>
                <th className="px-5 py-3">Due</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Amount</th>
                <th className="px-5 py-3 text-right">Portal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentInvoices.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-sm text-slate-400">
                    No invoices yet. Create your first invoice to start accepting online payments.
                  </td>
                </tr>
              ) : (
                recentInvoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900">{inv.number}</p>
                      <p className="text-xs text-slate-500">{inv.title}</p>
                    </td>
                    <td className="px-5 py-3.5 text-slate-700">
                      {inv.clientCompany || inv.clientName}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-500">{formatDate(inv.dueDate)}</td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={inv.status} />
                    </td>
                    <td className="px-5 py-3.5 text-right font-semibold text-slate-900 tabular-nums">
                      {formatMoney(inv.totalCents, currency)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <Link
                        to={`/portal/${inv.portalToken}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-brand-400 hover:text-brand-700"
                      >
                        Open
                        <ExternalLink className="h-3 w-3" />
                      </Link>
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
