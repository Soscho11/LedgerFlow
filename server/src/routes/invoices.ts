import { Router } from 'express';
import { z } from 'zod';
import { db, uid, portalToken, logActivity, getFeeTier } from '../db.js';
import { requireAuth, type AuthedRequest } from '../auth.js';
import { calculateCommission } from '../fees.js';

const router = Router();
router.use(requireAuth);

const lineItemSchema = z
  .object({
    description: z.string().trim().min(1).max(200),
    quantity: z.number().positive().max(10000),
    unitPriceCents: z.number().int().min(0).max(100000000),
  })
  .strict();

const invoiceSchema = z
  .object({
    clientId: z.string().min(1).max(64),
    title: z.string().trim().min(2).max(160),
    items: z.array(lineItemSchema).min(1).max(100),
    discountCents: z.number().int().min(0).max(1000000000).optional().default(0),
    taxPercent: z.number().min(0).max(50).optional().default(0),
    feePayer: z.enum(['client', 'merchant']).optional(),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    notes: z.string().trim().max(1500).optional().default(''),
    status: z.enum(['draft', 'sent']).optional().default('sent'),
  })
  .strict();

function formatInvoice(r: Record<string, unknown>) {
  return {
    id: r.id,
    clientId: r.client_id,
    clientName: r.client_name,
    clientEmail: r.client_email,
    clientCompany: r.client_company,
    proposalId: r.proposal_id,
    number: r.number,
    title: r.title,
    items: JSON.parse(String(r.items_json)),
    subtotalCents: r.subtotal_cents,
    discountCents: r.discount_cents,
    taxPercent: r.tax_percent,
    taxCents: r.tax_cents,
    totalCents: r.total_cents,
    feePayer: r.fee_payer,
    feePercent: r.fee_percent,
    feeFixedCents: r.fee_fixed_cents,
    platformFeeCents: r.platform_fee_cents,
    clientTotalCents: r.client_total_cents,
    netPayoutCents: r.net_payout_cents,
    status: r.status,
    dueDate: r.due_date,
    notes: r.notes,
    portalToken: r.portal_token,
    paidAt: r.paid_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

router.get('/', (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT i.*, c.name AS client_name, c.email AS client_email, c.company AS client_company
       FROM invoices i
       JOIN clients c ON c.id = i.client_id
       WHERE i.user_id = ?
       ORDER BY i.created_at DESC`
    )
    .all(req.user!.userId) as Array<Record<string, unknown>>;

  res.json({ invoices: rows.map(formatInvoice) });
});

router.post('/', (req: AuthedRequest, res) => {
  const parsed = invoiceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid invoice data' });
    return;
  }

  const d = parsed.data;
  const userId = req.user!.userId;

  const client = db
    .prepare('SELECT id, name, company FROM clients WHERE id = ? AND user_id = ?')
    .get(d.clientId, userId) as { id: string; name: string; company: string } | undefined;
  if (!client) {
    res.status(404).json({ error: 'Selected client not found' });
    return;
  }

  const user = db
    .prepare('SELECT tier, invoice_prefix, default_fee_payer FROM users WHERE id = ?')
    .get(userId) as { tier: string; invoice_prefix: string; default_fee_payer: 'client' | 'merchant' };

  const tier = getFeeTier(user.tier);
  const feePayer = d.feePayer ?? user.default_fee_payer;

  const calc = calculateCommission(d.items, d.discountCents, d.taxPercent, feePayer, {
    percentRate: tier.percent_rate,
    fixedFeeCents: tier.fixed_fee_cents,
  });

  const invCount = (db.prepare('SELECT COUNT(*) AS count FROM invoices WHERE user_id = ?').get(userId) as { count: number }).count;
  const number = `${user.invoice_prefix}-${1001 + invCount}`;
  const id = uid('inv');
  const token = portalToken();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO invoices (id, user_id, client_id, proposal_id, number, title, items_json, subtotal_cents, discount_cents, tax_percent, tax_cents, total_cents, fee_payer, fee_percent, fee_fixed_cents, platform_fee_cents, client_total_cents, net_payout_cents, status, due_date, notes, portal_token, created_at, updated_at)
     VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    userId,
    d.clientId,
    number,
    d.title.trim(),
    JSON.stringify(d.items),
    calc.subtotalCents,
    calc.discountCents,
    calc.taxPercent,
    calc.taxCents,
    calc.totalCents,
    calc.feePayer,
    calc.feePercent,
    calc.feeFixedCents,
    calc.platformFeeCents,
    calc.clientTotalCents,
    calc.netPayoutCents,
    d.status,
    d.dueDate,
    d.notes.trim(),
    token,
    now,
    now
  );

  logActivity(
    userId,
    'invoice',
    `${d.status === 'sent' ? 'Sent' : 'Drafted'} ${number} to ${client.company || client.name}`,
    'invoice',
    id
  );

  const created = db
    .prepare(
      `SELECT i.*, c.name AS client_name, c.email AS client_email, c.company AS client_company
       FROM invoices i JOIN clients c ON c.id = i.client_id WHERE i.id = ?`
    )
    .get(id) as Record<string, unknown>;

  res.status(201).json({ invoice: formatInvoice(created) });
});

router.patch('/:id/status', (req: AuthedRequest, res) => {
  const schema = z.object({ status: z.enum(['draft', 'sent', 'overdue']) }).strict();
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid status update' });
    return;
  }

  const existing = db
    .prepare('SELECT id, number, status FROM invoices WHERE id = ? AND user_id = ?')
    .get(String(req.params.id), req.user!.userId) as { id: string; number: string; status: string } | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Invoice not found' });
    return;
  }
  if (existing.status === 'paid') {
    res.status(400).json({ error: 'Paid invoices cannot be reverted to unpaid status' });
    return;
  }

  db.prepare('UPDATE invoices SET status = ?, updated_at = ? WHERE id = ?').run(
    parsed.data.status,
    new Date().toISOString(),
    existing.id
  );

  res.json({ ok: true });
});

router.delete('/:id', (req: AuthedRequest, res) => {
  const existing = db
    .prepare('SELECT id, status FROM invoices WHERE id = ? AND user_id = ?')
    .get(String(req.params.id), req.user!.userId) as { id: string; status: string } | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Invoice not found' });
    return;
  }
  if (existing.status === 'paid') {
    res.status(400).json({ error: 'Paid invoices are part of the financial ledger and cannot be deleted' });
    return;
  }
  db.prepare('DELETE FROM invoices WHERE id = ?').run(existing.id);
  res.json({ ok: true });
});

export default router;
