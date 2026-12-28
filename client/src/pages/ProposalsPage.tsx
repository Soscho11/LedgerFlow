import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Plus,
  ExternalLink,
  Copy,
  Check,
  ArrowRightLeft,
  Trash2,
  Loader2,
  Send,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatMoney, formatDate } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import type { Client, Proposal } from '../types';

interface DraftItem {
  description: string;
  quantity: string;
  unitPriceDollars: string;
}

export function ProposalsPage() {
  const { user } = useAuth();
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [clientId, setClientId] = useState('');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [scope, setScope] = useState('');
  const [depositPercent, setDepositPercent] = useState(30);
  const [validUntil, setValidUntil] = useState(new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10));
  const [status, setStatus] = useState<'draft' | 'sent'>('sent');
  const [items, setItems] = useState<DraftItem[]>([
    { description: 'Discovery & Strategy Sprint', quantity: '1', unitPriceDollars: '2500' },
  ]);

  const load = async () => {
    const [pRes, cRes] = await Promise.all([
      apiRequest<{ proposals: Proposal[] }>('/api/proposals'),
      apiRequest<{ clients: Client[] }>('/api/clients'),
    ]);
    setProposals(pRes.proposals);
    setClients(cRes.clients);
    if (!clientId && cRes.clients[0]) setClientId(cRes.clients[0].id);
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  const copyPortalLink = async (token: string, id: string) => {
    const url = `${window.location.origin}/portal/${token}`;
    await navigator.clipboard.writeText(url);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payloadItems = items
        .filter((i) => i.description.trim())
        .map((i) => ({
          description: i.description.trim(),
          quantity: Math.max(0.1, Number(i.quantity) || 1),
          unitPriceCents: Math.round((Number(i.unitPriceDollars) || 0) * 100),
        }));
      await apiRequest('/api/proposals', {
        method: 'POST',
        body: JSON.stringify({
          clientId,
          title,
          summary,
          scope,
          depositPercent: Number(depositPercent),
          validUntil,
          status,
          items: payloadItems,
        }),
      });
      setModalOpen(false);
      setTitle('');
      setSummary('');
      setScope('');
      setItems([{ description: 'Project Phase 1', quantity: '1', unitPriceDollars: '3000' }]);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create proposal');
    } finally {
      setSaving(false);
    }
  };

  const convertToInvoice = async (p: Proposal, depositOnly: boolean) => {
    try {
      const res = await apiRequest<{ invoiceNumber: string }>(`/api/proposals/${p.id}/convert`, {
        method: 'POST',
        body: JSON.stringify({ depositOnly }),
      });
      alert(`Created invoice ${res.invoiceNumber}! View it under Invoices.`);
      await load();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Conversion failed');
    }
  };

  const markSent = async (id: string) => {
    await apiRequest(`/api/proposals/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'sent' }),
    });
    await load();
  };

  const remove = async (id: string) => {
    if (!confirm('Delete this proposal?')) return;
    await apiRequest(`/api/proposals/${id}`, { method: 'DELETE' });
    await load();
  };

  const subtotalPreviewCents = items.reduce(
    (s, i) => s + Math.round((Number(i.quantity) || 0) * (Number(i.unitPriceDollars) || 0) * 100),
    0
  );
  const currency = user?.defaultCurrency || 'USD';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Proposals</h1>
          <p className="mt-1 text-sm text-slate-500">
            Send e-signable scopes with automatic booking deposits that convert directly into invoices.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          disabled={clients.length === 0}
          className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          New Proposal
        </button>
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
                  <th className="px-5 py-3">Proposal</th>
                  <th className="px-5 py-3">Client</th>
                  <th className="px-5 py-3">Deposit</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Value</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {proposals.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-12 text-center text-sm text-slate-400">
                      No proposals yet. Create one to start closing deals with e-signatures.
                    </td>
                  </tr>
                ) : (
                  proposals.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/50">
                      <td className="px-5 py-4">
                        <p className="font-semibold text-slate-900">{p.number} · {p.title}</p>
                        <p className="text-xs text-slate-500">
                          Valid until {formatDate(p.validUntil)}
                          {p.signatureName ? ` · Signed by ${p.signatureName}` : ''}
                        </p>
                      </td>
                      <td className="px-5 py-4 text-slate-700">{p.clientCompany || p.clientName}</td>
                      <td className="px-5 py-4 text-xs text-slate-600 tabular-nums">
                        {p.depositPercent}% ({formatMoney(Math.round((p.totalCents * p.depositPercent) / 100), currency)})
                      </td>
                      <td className="px-5 py-4">
                        <StatusBadge status={p.status} />
                      </td>
                      <td className="px-5 py-4 text-right font-semibold text-slate-900 tabular-nums">
                        {formatMoney(p.totalCents, currency)}
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center justify-end gap-1.5">
                          {p.status === 'draft' && (
                            <button
                              type="button"
                              onClick={() => void markSent(p.id)}
                              title="Mark as sent"
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                            >
                              <Send className="h-3 w-3" /> Send
                            </button>
                          )}
                          {!p.convertedInvoiceId && p.status !== 'declined' && (
                            <button
                              type="button"
                              onClick={() => void convertToInvoice(p, p.depositPercent > 0 && p.depositPercent < 100)}
                              title="Convert to invoice"
                              className="inline-flex items-center gap-1 rounded-md border border-brand-200 bg-brand-50 px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-100"
                            >
                              <ArrowRightLeft className="h-3 w-3" />
                              {p.depositPercent > 0 && p.depositPercent < 100 ? 'Deposit Inv' : 'Invoice'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void copyPortalLink(p.portalToken, p.id)}
                            title="Copy client portal link"
                            className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                          >
                            {copiedId === p.id ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                          </button>
                          <Link
                            to={`/portal/${p.portalToken}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Open client portal"
                            className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:border-brand-400 hover:text-brand-700"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </Link>
                          <button
                            type="button"
                            onClick={() => void remove(p.id)}
                            title="Delete"
                            className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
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
        title="Create Proposal"
        subtitle="Clients can review, e-sign, and pay the booking deposit through their shareable portal link."
        size="lg"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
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
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">Valid Until *</label>
              <input
                type="date"
                required
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">Proposal Title *</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Q1 Website Redesign & Conversion Sprint"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600"
            />
          </div>

          <div>
            <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">Executive Summary</label>
            <textarea
              rows={2}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Brief overview of expected outcomes and value..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600"
            />
          </div>

          <div>
            <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">Deliverables & Scope</label>
            <textarea
              rows={3}
              value={scope}
              onChange={(e) => setScope(e.target.value)}
              placeholder="Phase 1: Discovery...&#10;Phase 2: Execution..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600"
            />
          </div>

          {/* Line Items */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">Line Items</label>
              <button
                type="button"
                onClick={() => setItems([...items, { description: '', quantity: '1', unitPriceDollars: '1000' }])}
                className="text-xs font-semibold text-brand-700 hover:underline"
              >
                + Add item
              </button>
            </div>
            <div className="space-y-2">
              {items.map((item, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2">
                  <input
                    required
                    placeholder="Deliverable description"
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
                    placeholder="Qty"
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

          <div className="grid gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-3">
            <div>
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">Booking Deposit %</label>
              <input
                type="number"
                min="0"
                max="100"
                value={depositPercent}
                onChange={(e) => setDepositPercent(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-brand-600"
              />
            </div>
            <div>
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">Initial Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'draft' | 'sent')}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-brand-600"
              >
                <option value="sent">Sent (Ready to sign)</option>
                <option value="draft">Draft</option>
              </select>
            </div>
            <div className="flex flex-col justify-center text-right">
              <span className="text-xs text-slate-500">Total Value</span>
              <span className="text-lg font-bold text-slate-900 tabular-nums">
                {formatMoney(subtotalPreviewCents, currency)}
              </span>
              <span className="text-[11px] text-brand-700 tabular-nums">
                Deposit due on sign: {formatMoney(Math.round((subtotalPreviewCents * depositPercent) / 100), currency)}
              </span>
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
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Create Proposal
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
