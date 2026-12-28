import { Router } from 'express';
import { z } from 'zod';
import { db, uid, logActivity } from '../db.js';
import { requireAuth, type AuthedRequest } from '../auth.js';

const router = Router();
router.use(requireAuth);

const clientSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(180),
    company: z.string().trim().max(140).optional().default(''),
    phone: z.string().trim().max(50).optional().default(''),
    address: z.string().trim().max(240).optional().default(''),
    notes: z.string().trim().max(1000).optional().default(''),
  })
  .strict();

router.get('/', (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT c.*,
        COALESCE(SUM(CASE WHEN i.status = 'paid' THEN i.total_cents ELSE 0 END), 0) AS total_paid_cents,
        COALESCE(SUM(CASE WHEN i.status IN ('sent', 'overdue') THEN i.total_cents ELSE 0 END), 0) AS total_open_cents,
        COUNT(DISTINCT i.id) AS invoice_count
       FROM clients c
       LEFT JOIN invoices i ON i.client_id = c.id
       WHERE c.user_id = ?
       GROUP BY c.id
       ORDER BY c.created_at DESC`
    )
    .all(req.user!.userId) as Array<Record<string, unknown>>;

  res.json({
    clients: rows.map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      company: r.company,
      phone: r.phone,
      address: r.address,
      notes: r.notes,
      totalPaidCents: r.total_paid_cents,
      totalOpenCents: r.total_open_cents,
      invoiceCount: r.invoice_count,
      createdAt: r.created_at,
    })),
  });
});

router.post('/', (req: AuthedRequest, res) => {
  const parsed = clientSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid client data' });
    return;
  }

  const id = uid('cli');
  const now = new Date().toISOString();
  const d = parsed.data;

  db.prepare(
    `INSERT INTO clients (id, user_id, name, email, company, phone, address, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, req.user!.userId, d.name.trim(), d.email.trim(), d.company.trim(), d.phone.trim(), d.address.trim(), d.notes.trim(), now);

  logActivity(req.user!.userId, 'client', `Added client ${d.company ? d.company : d.name}`, 'client', id);

  res.status(201).json({
    client: {
      id,
      name: d.name.trim(),
      email: d.email.trim(),
      company: d.company.trim(),
      phone: d.phone.trim(),
      address: d.address.trim(),
      notes: d.notes.trim(),
      totalPaidCents: 0,
      totalOpenCents: 0,
      invoiceCount: 0,
      createdAt: now,
    },
  });
});

router.put('/:id', (req: AuthedRequest, res) => {
  const parsed = clientSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid client data' });
    return;
  }

  const id = String(req.params.id);
  const existing = db
    .prepare('SELECT id FROM clients WHERE id = ? AND user_id = ?')
    .get(id, req.user!.userId);
  if (!existing) {
    res.status(404).json({ error: 'Client not found' });
    return;
  }

  const d = parsed.data;
  db.prepare(
    `UPDATE clients SET name = ?, email = ?, company = ?, phone = ?, address = ?, notes = ?
     WHERE id = ? AND user_id = ?`
  ).run(
    d.name.trim(),
    d.email.trim(),
    d.company.trim(),
    d.phone.trim(),
    d.address.trim(),
    d.notes.trim(),
    id,
    req.user!.userId
  );

  res.json({ ok: true });
});

router.delete('/:id', (req: AuthedRequest, res) => {
  const result = db
    .prepare('DELETE FROM clients WHERE id = ? AND user_id = ?')
    .run(String(req.params.id), req.user!.userId);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Client not found' });
    return;
  }
  res.json({ ok: true });
});

export default router;
