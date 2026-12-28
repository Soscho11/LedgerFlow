import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Copy, Check, ExternalLink, Trash2, Loader2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatMoney, formatDate, previewCommission } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import type { Client, FeePayer, Invoice } from '../types';

interface DraftItem {
  description: string;
  quantity: string;
  unitPriceDollars: string;
}

export function InvoicesPage() {
  const { user } = useAuth();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'sent' | 'paid' | 'overdue' | 'draft'>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [clientId, setClientId] = useState('');
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10));
  const [discountDollars, setDiscountDollars] = useState('0');
  const [taxPercent, setTaxPercent] = useState('0');
  const [feePayer, setFeePayer] = useState<FeePayer>(user?.defaultFeePayer || 'client');
  const [notes, setNotes] = useState('Thank you for your business! Pay securely online.');
  const [status, setStatus] = useState<'sent' | 'draft'>('sent');
  const [items, setItems] = useState<DraftItem[]>([
    { description: 'Design & Development Milestone', quantity: '1', unitPriceDollars: '2000' },
  ]);

  const load = async () => {
    const [iRes, cRes] = await Promise.all([
      apiRequest<{ invoices: Invoice[] }>('/api/invoices'),
      apiRequest<{ clients: Client[] }>('/api/clients'),
    ]);
    setInvoices(iRes.invoices);
    setClients(cRes.clients);
    if (!clientId && cRes.clients[0]) setClientId(cRes.clients[0].id);
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  const copyPortalLink = async (token: string, id: string) => {
    await navigator.clipboard.writeText(`${window.location.origin}/portal/${token}`);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const parsedItems = items.map((i) => ({
    description: i.description.trim() || 'Item',
    quantity: Math.max(0.01, Number(i.quantity) || 0),
    unitPriceCents: Math.round((Number(i.unitPriceDollars) || 0) * 100),
  }));

  const preview = previewCommission(
    parsedItems,
    Math.round((Number(discountDollars) || 0) * 100),
    Number(taxPercent) || 0,
    feePayer,
    user?.feePercent ?? 2.9,
    user?.feeFixedCents ?? 30
  );

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await apiRequest('/api/invoices', {
        method: 'POST',
        body: JSON.stringify({
          clientId,
          title,
          dueDate,
          discountCents: Math.round((Number(discountDollars) || 0) * 100),
          taxPercent: Number(taxPercent) || 0,
          feePayer,
          notes,
          status,
          items: parsedItems,
        }),
      });
      setModalOpen(false);
      setTitle('');
      setDiscountDollars('0');
      setTaxPercent('0');
      setItems([{ description: 'Consulting Services', quantity: '1', unitPriceDollars: '1500' }]);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create invoice');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (inv: Invoice) => {
    if (!confirm(`Delete invoice ${inv.number}?`)) return;
    try {
      await apiRequest(`/api/invoices/${inv.id}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Could not delete invoice');
    }
  };

  const filtered = filter === 'all' ? invoices : invoices.filter((i) => i.status === filter);
  const currency = user?.defaultCurrency || 'USD';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Invoices</h1>
          <p className="mt-1 text-sm text-slate-500">
            Create invoices with live platform commission calculation and shareable checkout portals.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          disabled={clients.length === 0}
          className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          New Invoice
        </button>
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {(['all', 'sent', 'overdue', 'paid', 'draft'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
              filter === f
                ? 'bg-slate-900 text-white'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex h-48 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-brand-600" />
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3">Invoice</th>
                  <th className="px-5 py-3">Client</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Client Total</th>
                  <th className="px-5 py-3 text-right">Platform Fee</th>
                  <th className="px-5 py-3 text-right">Net Payout</th>
                  <th className="px-5 py-3 text-right">Portal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-12 text-center text-sm text-slate-400">
                      No invoices match this filter.
                    </td>
                  </tr>
                ) : (
                  filtered.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-slate-900">{inv.number}</p>
                        <p className="text-xs text-slate-500">{inv.title} · Due {formatDate(inv.dueDate)}</p>
                      </td>
                      <td className="px-5 py-3.5 text-slate-700">{inv.clientCompany || inv.clientName}</td>
                      <td className="px-5 py-3.5">
                        <StatusBadge status={inv.status} />
                      </td>
                      <td className="px-5 py-3.5 text-right font-medium text-slate-900 tabular-nums">
                        {formatMoney(inv.clientTotalCents, currency)}
                      </td>
                      <td className="px-5 py-3.5 text-right text-xs text-slate-500 tabular-nums">
                        {formatMoney(inv.platformFeeCents, currency)}
                        <span className="block text-[10px] text-slate-400">
                          {inv.feePayer === 'client' ? 'client pays' : 'absorbed'}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right font-semibold text-emerald-700 tabular-nums">
                        {formatMoney(inv.netPayoutCents, currency)}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => void copyPortalLink(inv.portalToken, inv.id)}
                            title="Copy payment link"
                            className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                          >
                            {copiedId === inv.id ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                          </button>
                          <Link
                            to={`/portal/${inv.portalToken}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:border-brand-400 hover:text-brand-700"
                          >
                            Pay Page <ExternalLink className="h-3 w-3" />
                          </Link>
                          {inv.status !== 'paid' && (
                            <button
                              type="button"
                              onClick={() => void remove(inv)}
                              className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              title="Delete"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create Invoice"
        subtitle="Exact commission and payout amounts are computed server-side for ledger integrity."
        size="xl"
      >
        <form onSubmit={handleCreate} className="space-y-5">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">Client *</label>
              <select
                required
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-600"
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.company ? `${c.company} (${c.name})` : c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">Due Date *</label>
              <input
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600"
              />
            </div>
            <div>
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'sent' | 'draft')}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-600"
              >
                <option value="sent">Sent (Ready to pay)</option>
                <option value="draft">Draft</option>
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">Invoice Title *</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Monthly Retainer — January"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600"
            />
          </div>

          {/* Line items */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">Line Items</label>
              <button
                type="button"
                onClick={() => setItems([...items, { description: '', quantity: '1', unitPriceDollars: '500' }])}
                className="text-xs font-semibold text-brand-700 hover:underline"
              >
                + Add line item
              </button>
            </div>
            <div className="space-y-2">
              {items.map((item, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2">
                  <input
                    required
                    placeholder="Service or milestone"
                    value={item.description}
                    onChange={(e) => {
                      const next = [...items];
                      next[idx].description = e.target.value;
                      setItems(next);
                    }}
                    className="col-span-6 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600"
                  />
                  <input
                    type="number"
                    min="0.1"
                    step="any"
                    value={item.quantity}
                    onChange={(e) => {
                      const next = [...items];
                      next[idx].quantity = e.target.value;
                      setItems(next);
                    }}
                    className="col-span-2 rounded-lg border border-slate-300 px-2.5 py-2 text-sm outline-none focus:border-brand-600"
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="Price $"
                    value={item.unitPriceDollars}
                    onChange={(e) => {
                      const next = [...items];
                      next[idx].unitPriceDollars = e.target.value;
                      setItems(next);
                    }}
                    className="col-span-3 rounded-lg border border-slate-300 px-2.5 py-2 text-sm outline-none focus:border-brand-600"
                  />
                  <button
                    type="button"
                    disabled={items.length === 1}
                    onClick={() => setItems(items.filter((_, i) => i !== idx))}
                    className="col-span-1 flex items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Tax, Discount, Fee Payer & Live Breakdown */}
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">Discount ($)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={discountDollars}
                    onChange={(e) => setDiscountDollars(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">Tax (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="50"
                    step="0.1"
                    value={taxPercent}
                    onChange={(e) => setTaxPercent(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Who pays the {user?.feePercent}% + ${((user?.feeFixedCents || 30) / 100).toFixed(2)} platform fee?
                </label>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setFeePayer('client')}
                    className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                      feePayer === 'client'
                        ? 'border-brand-600 bg-brand-50 text-brand-800'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Pass to client (keep 100%)
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeePayer('merchant')}
                    className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                      feePayer === 'merchant'
                        ? 'border-brand-600 bg-brand-50 text-brand-800'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Absorb fee
                  </button>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">Notes</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600"
                />
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Live Commission Breakdown
              </p>
              <div className="mt-3 space-y-2 tabular-nums">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span>{formatMoney(preview.subtotalCents, currency)}</span>
                </div>
                {preview.discountCents > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Discount</span>
                    <span>-{formatMoney(preview.discountCents, currency)}</span>
                  </div>
                )}
                {preview.taxCents > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>Tax ({taxPercent}%)</span>
                    <span>{formatMoney(preview.taxCents, currency)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-slate-200 pt-2 font-semibold text-slate-900">
                  <span>Invoice Face Value</span>
                  <span>{formatMoney(preview.totalCents, currency)}</span>
                </div>
                <div className="flex justify-between text-brand-700">
                  <span>Platform Commission ({feePayer === 'client' ? 'added' : 'deducted'})</span>
                  <span>{formatMoney(preview.platformFeeCents, currency)}</span>
                </div>
                <div className="flex justify-between text-slate-700">
                  <span>Client Pays Online</span>
                  <span className="font-semibold">{formatMoney(preview.clientTotalCents, currency)}</span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-emerald-700">
                  <span>Your Net Payout</span>
                  <span>{formatMoney(preview.netPayoutCents, currency)}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Create Invoice
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
