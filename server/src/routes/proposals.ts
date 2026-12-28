import { Router } from 'express';
import { z } from 'zod';
import { db, uid, portalToken, logActivity, getFeeTier, withTransaction } from '../db.js';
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

const proposalSchema = z
  .object({
    clientId: z.string().min(1).max(64),
    title: z.string().trim().min(2).max(160),
    summary: z.string().trim().max(2000).optional().default(''),
    scope: z.string().trim().max(4000).optional().default(''),
    items: z.array(lineItemSchema).min(1).max(100),
    depositPercent: z.number().int().min(0).max(100).optional().default(30),
    taxPercent: z.number().min(0).max(50).optional().default(0),
    validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    status: z.enum(['draft', 'sent']).optional().default('draft'),
  })
  .strict();

function formatProposal(r: Record<string, unknown>) {
  return {
    id: r.id,
    clientId: r.client_id,
    clientName: r.client_name,
    clientEmail: r.client_email,
    clientCompany: r.client_company,
    number: r.number,
    title: r.title,
    summary: r.summary,
    scope: r.scope,
    items: JSON.parse(String(r.items_json)),
    subtotalCents: r.subtotal_cents,
    depositPercent: r.deposit_percent,
    taxPercent: r.tax_percent,
    totalCents: r.total_cents,
    status: r.status,
    portalToken: r.portal_token,
    validUntil: r.valid_until,
    signatureName: r.signature_name,
    signatureDate: r.signature_date,
    convertedInvoiceId: r.converted_invoice_id,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function nextProposalNumber(userId: string): string {
  const count = (db.prepare('SELECT COUNT(*) AS count FROM proposals WHERE user_id = ?').get(userId) as { count: number }).count;
  return `PROP-${101 + count}`;
}

router.get('/', (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT p.*, c.name AS client_name, c.email AS client_email, c.company AS client_company
       FROM proposals p
       JOIN clients c ON c.id = p.client_id
       WHERE p.user_id = ?
       ORDER BY p.created_at DESC`
    )
    .all(req.user!.userId) as Array<Record<string, unknown>>;

  res.json({ proposals: rows.map(formatProposal) });
});

router.post('/', (req: AuthedRequest, res) => {
  const parsed = proposalSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid proposal data' });
    return;
  }

  const d = parsed.data;
  const client = db
    .prepare('SELECT id, name, company FROM clients WHERE id = ? AND user_id = ?')
    .get(d.clientId, req.user!.userId) as { id: string; name: string; company: string } | undefined;
  if (!client) {
    res.status(404).json({ error: 'Selected client not found' });
    return;
  }

  const subtotalCents = d.items.reduce((s, item) => s + Math.round(item.quantity * item.unitPriceCents), 0);
  const taxCents = Math.round((subtotalCents * d.taxPercent) / 100);
  const totalCents = subtotalCents + taxCents;

  const id = uid('prop');
  const number = nextProposalNumber(req.user!.userId);
  const token = portalToken();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO proposals (id, user_id, client_id, number, title, summary, scope, items_json, subtotal_cents, deposit_percent, tax_percent, total_cents, status, portal_token, valid_until, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    req.user!.userId,
    d.clientId,
    number,
    d.title.trim(),
    d.summary.trim(),
    d.scope.trim(),
    JSON.stringify(d.items),
    subtotalCents,
    d.depositPercent,
    d.taxPercent,
    totalCents,
    d.status,
    token,
    d.validUntil,
    now,
    now
  );

  logActivity(
    req.user!.userId,
    'proposal',
    `${d.status === 'sent' ? 'Sent' : 'Drafted'} ${number} for ${client.company || client.name}`,
    'proposal',
    id
  );

  const created = db
    .prepare(
      `SELECT p.*, c.name AS client_name, c.email AS client_email, c.company AS client_company
       FROM proposals p JOIN clients c ON c.id = p.client_id WHERE p.id = ?`
    )
    .get(id) as Record<string, unknown>;

  res.status(201).json({ proposal: formatProposal(created) });
});

router.patch('/:id/status', (req: AuthedRequest, res) => {
  const schema = z.object({ status: z.enum(['draft', 'sent', 'declined']) }).strict();
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid status' });
    return;
  }

  const existing = db
    .prepare('SELECT id, number FROM proposals WHERE id = ? AND user_id = ?')
    .get(String(req.params.id), req.user!.userId) as { id: string; number: string } | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Proposal not found' });
    return;
  }

  db.prepare('UPDATE proposals SET status = ?, updated_at = ? WHERE id = ?').run(
    parsed.data.status,
    new Date().toISOString(),
    existing.id
  );

  if (parsed.data.status === 'sent') {
    logActivity(req.user!.userId, 'proposal', `Marked ${existing.number} as sent to client`, 'proposal', existing.id);
  }

  res.json({ ok: true });
});

router.post('/:id/convert', (req: AuthedRequest, res) => {
  const userId = req.user!.userId;
  const proposalId = String(req.params.id);
  const depositOnly = Boolean(req.body?.depositOnly);

  const outcome = withTransaction(() => {
    const proposal = db
      .prepare('SELECT * FROM proposals WHERE id = ? AND user_id = ?')
      .get(proposalId, userId) as Record<string, unknown> | undefined;
    if (!proposal) {
      return { status: 404, error: 'Proposal not found' } as const;
    }
    if (proposal.converted_invoice_id) {
      return { status: 409, error: 'This proposal has already been converted to an invoice' } as const;
    }

    const user = db
      .prepare('SELECT tier, invoice_prefix, default_fee_payer FROM users WHERE id = ?')
      .get(userId) as { tier: string; invoice_prefix: string; default_fee_payer: 'client' | 'merchant' };

    const tier = getFeeTier(user.tier);
    const depositPercent = Number(proposal.deposit_percent || 0);
    const rawItems = JSON.parse(String(proposal.items_json)) as Array<{
      description: string;
      quantity: number;
      unitPriceCents: number;
    }>;

    const items =
      depositOnly && depositPercent > 0 && depositPercent < 100
        ? [
            {
              description: `${depositPercent}% Booking Deposit — ${String(proposal.title)}`,
              quantity: 1,
              unitPriceCents: Math.round((Number(proposal.subtotal_cents) * depositPercent) / 100),
            },
          ]
        : rawItems;

    const calc = calculateCommission(items, 0, Number(proposal.tax_percent || 0), user.default_fee_payer, {
      percentRate: tier.percent_rate,
      fixedFeeCents: tier.fixed_fee_cents,
    });

    const invCount = (db.prepare('SELECT COUNT(*) AS count FROM invoices WHERE user_id = ?').get(userId) as { count: number }).count;
    const invNumber = `${user.invoice_prefix}-${1001 + invCount}`;
    const invId = uid('inv');
    const invToken = portalToken();
    const now = new Date().toISOString();
    const dueDate = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);

    const upd = db
      .prepare(
        `UPDATE proposals SET converted_invoice_id = ?, status = 'accepted', updated_at = ?
         WHERE id = ? AND user_id = ? AND converted_invoice_id IS NULL`
      )
      .run(invId, now, String(proposal.id), userId);

    if (upd.changes !== 1) {
      return { status: 409, error: 'This proposal has already been converted to an invoice' } as const;
    }

    db.prepare(
      `INSERT INTO invoices (id, user_id, client_id, proposal_id, number, title, items_json, subtotal_cents, discount_cents, tax_percent, tax_cents, total_cents, fee_payer, fee_percent, fee_fixed_cents, platform_fee_cents, client_total_cents, net_payout_cents, status, due_date, notes, portal_token, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'sent', ?, ?, ?, ?, ?)`
    ).run(
      invId,
      userId,
      String(proposal.client_id),
      String(proposal.id),
      invNumber,
      depositOnly ? `${String(proposal.title)} (${depositPercent}% Deposit)` : String(proposal.title),
      JSON.stringify(items),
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
      dueDate,
      `Generated from proposal ${String(proposal.number)}.`,
      invToken,
      now,
      now
    );

    logActivity(userId, 'invoice', `Converted ${String(proposal.number)} into invoice ${invNumber}`, 'invoice', invId);
    return { status: 201, invoiceId: invId, invoiceNumber: invNumber, portalToken: invToken } as const;
  });

  if ('error' in outcome) {
    res.status(outcome.status).json({ error: outcome.error });
    return;
  }

  res.status(201).json({
    invoiceId: outcome.invoiceId,
    invoiceNumber: outcome.invoiceNumber,
    portalToken: outcome.portalToken,
  });
});

router.delete('/:id', (req: AuthedRequest, res) => {
  const result = db
    .prepare('DELETE FROM proposals WHERE id = ? AND user_id = ?')
    .run(String(req.params.id), req.user!.userId);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Proposal not found' });
    return;
  }
  res.json({ ok: true });
});

export default router;
