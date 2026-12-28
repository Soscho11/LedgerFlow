import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth, type AuthedRequest } from '../auth.js';

const router = Router();

router.use(requireAuth);

router.get('/', (req: AuthedRequest, res) => {
  const userId = req.user!.userId;

  const totals = db
    .prepare(
      `SELECT
        COALESCE(SUM(CASE WHEN status = 'paid' THEN net_payout_cents ELSE 0 END), 0) AS netCollectedCents,
        COALESCE(SUM(CASE WHEN status = 'paid' THEN client_total_cents ELSE 0 END), 0) AS grossCollectedCents,
        COALESCE(SUM(CASE WHEN status = 'paid' THEN platform_fee_cents ELSE 0 END), 0) AS feesTotalCents,
        COALESCE(SUM(CASE WHEN status IN ('sent', 'overdue') THEN total_cents ELSE 0 END), 0) AS pendingCents,
        COALESCE(SUM(CASE WHEN status = 'overdue' THEN total_cents ELSE 0 END), 0) AS overdueCents,
        COUNT(CASE WHEN status = 'paid' THEN 1 END) AS paidCount,
        COUNT(CASE WHEN status IN ('sent', 'overdue') THEN 1 END) AS openCount,
        COUNT(CASE WHEN status = 'overdue' THEN 1 END) AS overdueCount
       FROM invoices
       WHERE user_id = ?`
    )
    .get(userId) as Record<string, number>;

  const proposalStats = db
    .prepare(
      `SELECT
        COUNT(*) AS totalProposals,
        COUNT(CASE WHEN status = 'accepted' THEN 1 END) AS acceptedProposals,
        COUNT(CASE WHEN status = 'sent' THEN 1 END) AS sentProposals,
        COALESCE(SUM(CASE WHEN status = 'sent' THEN total_cents ELSE 0 END), 0) AS pipelineCents
       FROM proposals
       WHERE user_id = ?`
    )
    .get(userId) as Record<string, number>;

  const clientCount = (
    db.prepare('SELECT COUNT(*) AS count FROM clients WHERE user_id = ?').get(userId) as { count: number }
  ).count;

  const payoutPending = (
    db
      .prepare(
        `SELECT COALESCE(SUM(net_payout_cents), 0) AS pendingPayoutCents
         FROM payments WHERE user_id = ? AND status = 'succeeded' AND payout_status = 'pending'`
      )
      .get(userId) as { pendingPayoutCents: number }
  ).pendingPayoutCents;

  // Build 6-month revenue chart
  const months: Array<{ key: string; label: string; grossCents: number; netCents: number; feeCents: number }> = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const key = d.toISOString().slice(0, 7);
    const label = d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
    months.push({ key, label, grossCents: 0, netCents: 0, feeCents: 0 });
  }

  const paidRows = db
    .prepare(
      `SELECT substr(created_at, 1, 7) AS ym,
              SUM(gross_amount_cents) AS gross,
              SUM(net_payout_cents) AS net,
              SUM(platform_fee_cents) AS fee
       FROM payments
       WHERE user_id = ? AND status = 'succeeded'
       GROUP BY ym`
    )
    .all(userId) as Array<{ ym: string; gross: number; net: number; fee: number }>;

  for (const row of paidRows) {
    const bucket = months.find((m) => m.key === row.ym);
    if (bucket) {
      bucket.grossCents = row.gross || 0;
      bucket.netCents = row.net || 0;
      bucket.feeCents = row.fee || 0;
    }
  }

  const recentInvoices = db
    .prepare(
      `SELECT i.id, i.number, i.title, i.total_cents, i.net_payout_cents, i.status, i.due_date, i.portal_token, c.name AS client_name, c.company AS client_company
       FROM invoices i
       JOIN clients c ON c.id = i.client_id
       WHERE i.user_id = ?
       ORDER BY i.created_at DESC
       LIMIT 5`
    )
    .all(userId) as Array<{
    id: string;
    number: string;
    title: string;
    total_cents: number;
    net_payout_cents: number;
    status: string;
    due_date: string;
    portal_token: string;
    client_name: string;
    client_company: string;
  }>;

  const recentActivity = db
    .prepare(
      `SELECT id, type, message, entity_type, entity_id, created_at
       FROM activity_logs
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 8`
    )
    .all(userId) as Array<{
    id: string;
    type: string;
    message: string;
    entity_type: string | null;
    entity_id: string | null;
    created_at: string;
  }>;

  res.json({
    kpis: {
      ...totals,
      ...proposalStats,
      clientCount,
      pendingPayoutCents: payoutPending,
      winRate:
        proposalStats.totalProposals > 0
          ? Math.round((proposalStats.acceptedProposals / proposalStats.totalProposals) * 100)
          : 0,
    },
    chart: months.map((m) => ({
      month: m.label,
      gross: Math.round(m.grossCents) / 100,
      net: Math.round(m.netCents) / 100,
      fees: Math.round(m.feeCents) / 100,
    })),
    recentInvoices: recentInvoices.map((i) => ({
      id: i.id,
      number: i.number,
      title: i.title,
      totalCents: i.total_cents,
      netPayoutCents: i.net_payout_cents,
      status: i.status,
      dueDate: i.due_date,
      portalToken: i.portal_token,
      clientName: i.client_name,
      clientCompany: i.client_company,
    })),
    recentActivity: recentActivity.map((a) => ({
      id: a.id,
      type: a.type,
      message: a.message,
      entityType: a.entity_type,
      entityId: a.entity_id,
      createdAt: a.created_at,
    })),
  });
});

export default router;
