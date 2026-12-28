import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth, type AuthedRequest } from '../auth.js';

const router = Router();
router.use(requireAuth);

router.get('/', (req: AuthedRequest, res) => {
  const userId = req.user!.userId;

  const rows = db
    .prepare(
      `SELECT p.*, i.number AS invoice_number, i.title AS invoice_title, c.name AS client_name, c.company AS client_company
       FROM payments p
       JOIN invoices i ON i.id = p.invoice_id
       JOIN clients c ON c.id = p.client_id
       WHERE p.user_id = ?
       ORDER BY p.created_at DESC`
    )
    .all(userId) as Array<Record<string, unknown>>;

  const summary = db
    .prepare(
      `SELECT
        COALESCE(SUM(CASE WHEN status = 'succeeded' THEN gross_amount_cents ELSE 0 END), 0) AS totalGrossCents,
        COALESCE(SUM(CASE WHEN status = 'succeeded' THEN platform_fee_cents ELSE 0 END), 0) AS totalFeesCents,
        COALESCE(SUM(CASE WHEN status = 'succeeded' THEN net_payout_cents ELSE 0 END), 0) AS totalNetCents,
        COALESCE(SUM(CASE WHEN status = 'succeeded' AND payout_status = 'pending' THEN net_payout_cents ELSE 0 END), 0) AS pendingPayoutCents,
        COALESCE(SUM(CASE WHEN status = 'succeeded' AND payout_status = 'paid_out' THEN net_payout_cents ELSE 0 END), 0) AS settledPayoutCents
       FROM payments
       WHERE user_id = ?`
    )
    .get(userId) as Record<string, number>;

  res.json({
    summary,
    payments: rows.map((p) => ({
      id: p.id,
      invoiceId: p.invoice_id,
      invoiceNumber: p.invoice_number,
      invoiceTitle: p.invoice_title,
      clientName: p.client_name,
      clientCompany: p.client_company,
      provider: p.provider,
      providerRef: p.provider_ref,
      paymentMethod: p.payment_method,
      grossAmountCents: p.gross_amount_cents,
      platformFeeCents: p.platform_fee_cents,
      netPayoutCents: p.net_payout_cents,
      feePayer: p.fee_payer,
      status: p.status,
      payoutStatus: p.payout_status,
      createdAt: p.created_at,
      paidOutAt: p.paid_out_at,
    })),
  });
});

export default router;
