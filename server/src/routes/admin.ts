import { Router } from 'express';
import { z } from 'zod';
import { db, logSecurityEvent } from '../db.js';
import { requireAuth, requireAdmin, type AuthedRequest } from '../auth.js';

const router = Router();
router.use(requireAuth, requireAdmin);

router.get('/overview', (_req, res) => {
  const stats = db
    .prepare(
      `SELECT
        COALESCE(SUM(CASE WHEN status = 'succeeded' THEN gross_amount_cents ELSE 0 END), 0) AS totalGmvCents,
        COALESCE(SUM(CASE WHEN status = 'succeeded' THEN platform_fee_cents ELSE 0 END), 0) AS platformRevenueCents,
        COALESCE(SUM(CASE WHEN status = 'succeeded' THEN net_payout_cents ELSE 0 END), 0) AS totalMerchantPayoutsCents,
        COALESCE(SUM(CASE WHEN status = 'succeeded' AND payout_status = 'pending' THEN net_payout_cents ELSE 0 END), 0) AS pendingPayoutsCents,
        COUNT(CASE WHEN status = 'succeeded' THEN 1 END) AS totalTransactions
       FROM payments`
    )
    .get() as Record<string, number>;

  const merchantCount = (
    db.prepare(`SELECT COUNT(*) AS count FROM users WHERE role = 'merchant'`).get() as { count: number }
  ).count;

  const months: Array<{ key: string; month: string; gmv: number; revenue: number }> = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    months.push({
      key: d.toISOString().slice(0, 7),
      month: d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }),
      gmv: 0,
      revenue: 0,
    });
  }

  const byMonth = db
    .prepare(
      `SELECT substr(created_at, 1, 7) AS ym,
              SUM(gross_amount_cents) AS gmv,
              SUM(platform_fee_cents) AS revenue
       FROM payments WHERE status = 'succeeded'
       GROUP BY ym`
    )
    .all() as Array<{ ym: string; gmv: number; revenue: number }>;

  for (const row of byMonth) {
    const b = months.find((m) => m.key === row.ym);
    if (b) {
      b.gmv = Math.round(row.gmv || 0) / 100;
      b.revenue = Math.round(row.revenue || 0) / 100;
    }
  }

  const tiers = db
    .prepare('SELECT * FROM fee_tiers ORDER BY min_monthly_volume_cents ASC')
    .all() as Array<Record<string, unknown>>;

  const merchants = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.business_name, u.tier, u.created_at,
        COALESCE(SUM(CASE WHEN p.status = 'succeeded' THEN p.gross_amount_cents ELSE 0 END), 0) AS gmv_cents,
        COALESCE(SUM(CASE WHEN p.status = 'succeeded' THEN p.platform_fee_cents ELSE 0 END), 0) AS fee_generated_cents,
        COUNT(p.id) AS tx_count
       FROM users u
       LEFT JOIN payments p ON p.user_id = u.id
       WHERE u.role = 'merchant'
       GROUP BY u.id
       ORDER BY gmv_cents DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const pendingPayouts = db
    .prepare(
      `SELECT p.id, p.provider_ref, p.net_payout_cents, p.platform_fee_cents, p.created_at,
              u.business_name, i.number AS invoice_number
       FROM payments p
       JOIN users u ON u.id = p.user_id
       JOIN invoices i ON i.id = p.invoice_id
       WHERE p.status = 'succeeded' AND p.payout_status = 'pending'
       ORDER BY p.created_at ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const securityLogs = db
    .prepare(
      `SELECT id, user_id, event, severity, details, ip, created_at
       FROM security_audit_logs
       ORDER BY created_at DESC
       LIMIT 20`
    )
    .all() as Array<Record<string, unknown>>;

  res.json({
    stats: {
      ...stats,
      merchantCount,
      effectiveTakeRate:
        stats.totalGmvCents > 0
          ? Number(((stats.platformRevenueCents / stats.totalGmvCents) * 100).toFixed(2))
          : 0,
    },
    chart: months.map((m) => ({ month: m.month, gmv: m.gmv, revenue: m.revenue })),
    tiers: tiers.map((t) => ({
      id: t.id,
      label: t.label,
      percentRate: t.percent_rate,
      fixedFeeCents: t.fixed_fee_cents,
      minMonthlyVolumeCents: t.min_monthly_volume_cents,
      description: t.description,
      updatedAt: t.updated_at,
    })),
    merchants: merchants.map((m) => ({
      id: m.id,
      name: m.name,
      email: m.email,
      businessName: m.business_name,
      tier: m.tier,
      gmvCents: m.gmv_cents,
      feeGeneratedCents: m.fee_generated_cents,
      txCount: m.tx_count,
      createdAt: m.created_at,
    })),
    pendingPayouts: pendingPayouts.map((p) => ({
      id: p.id,
      providerRef: p.provider_ref,
      netPayoutCents: p.net_payout_cents,
      platformFeeCents: p.platform_fee_cents,
      businessName: p.business_name,
      invoiceNumber: p.invoice_number,
      createdAt: p.created_at,
    })),
    securityLogs: securityLogs.map((l) => ({
      id: l.id,
      event: l.event,
      severity: l.severity,
      details: l.details,
      ip: l.ip,
      createdAt: l.created_at,
    })),
  });
});

const tierUpdateSchema = z
  .object({
    percentRate: z.number().min(0.1).max(15),
    fixedFeeCents: z.number().int().min(0).max(500),
  })
  .strict();

router.patch('/tiers/:id', (req: AuthedRequest, res) => {
  const parsed = tierUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid commission rate' });
    return;
  }

  const tierId = String(req.params.id);
  const result = db
    .prepare('UPDATE fee_tiers SET percent_rate = ?, fixed_fee_cents = ?, updated_at = ? WHERE id = ?')
    .run(parsed.data.percentRate, parsed.data.fixedFeeCents, new Date().toISOString(), tierId);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Fee tier not found' });
    return;
  }

  logSecurityEvent({
    userId: req.user!.userId,
    event: 'admin_tier_rate_updated',
    severity: 'warning',
    details: `Updated fee tier "${tierId}" to ${parsed.data.percentRate}% + $${(parsed.data.fixedFeeCents / 100).toFixed(2)}`,
    ip: req.ip,
    userAgent: req.get('user-agent'),
  });

  res.json({ ok: true });
});

router.patch('/merchants/:id/tier', (req: AuthedRequest, res) => {
  const schema = z.object({ tier: z.enum(['standard', 'growth', 'pro']) }).strict();
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid tier' });
    return;
  }

  const merchantId = String(req.params.id);
  const result = db
    .prepare(`UPDATE users SET tier = ? WHERE id = ? AND role = 'merchant'`)
    .run(parsed.data.tier, merchantId);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Merchant not found' });
    return;
  }

  logSecurityEvent({
    userId: req.user!.userId,
    event: 'admin_merchant_tier_changed',
    severity: 'info',
    details: `Assigned merchant ${merchantId} to tier "${parsed.data.tier}"`,
    ip: req.ip,
    userAgent: req.get('user-agent'),
  });

  res.json({ ok: true });
});

router.post('/payouts/:paymentId/release', (req: AuthedRequest, res) => {
  const paymentId = String(req.params.paymentId);
  const result = db
    .prepare(
      `UPDATE payments
       SET payout_status = 'paid_out', paid_out_at = ?
       WHERE id = ? AND status = 'succeeded' AND payout_status = 'pending'`
    )
    .run(new Date().toISOString(), paymentId);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Pending payout not found' });
    return;
  }

  logSecurityEvent({
    userId: req.user!.userId,
    event: 'admin_payout_released',
    severity: 'info',
    details: `Released merchant payout for payment ${paymentId}`,
    ip: req.ip,
    userAgent: req.get('user-agent'),
  });

  res.json({ ok: true });
});

export default router;
