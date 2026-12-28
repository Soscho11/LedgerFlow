import { Router } from 'express';
import { z } from 'zod';
import { db, uid, portalToken, logActivity, logSecurityEvent, getFeeTier, withTransaction } from '../db.js';
import { calculateCommission } from '../fees.js';
import { isLiveStripeConfigured, processInvoicePayment } from '../stripe.js';

const router = Router();
const TOKEN_REGEX = /^[A-Za-z0-9_-]{8,64}$/;

// Public unauthenticated Client Portal lookup by unguessable portal_token
router.get('/:token', (req, res) => {
  const token = String(req.params.token || '');
  if (!TOKEN_REGEX.test(token)) {
    res.status(404).json({ error: 'This client portal link is invalid or has expired' });
    return;
  }

  const invoice = db
    .prepare(
      `SELECT i.*,
        c.name AS client_name, c.email AS client_email, c.company AS client_company, c.address AS client_address,
        u.name AS merchant_name, u.business_name AS merchant_business, u.email AS merchant_email, u.default_currency, u.brand_color
       FROM invoices i
       JOIN clients c ON c.id = i.client_id
       JOIN users u ON u.id = i.user_id
       WHERE i.portal_token = ?`
    )
    .get(token) as Record<string, unknown> | undefined;

  if (invoice) {
    const payment = db
      .prepare('SELECT provider, provider_ref, payment_method, created_at FROM payments WHERE invoice_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(String(invoice.id)) as Record<string, unknown> | undefined;

    const feePayer = String(invoice.fee_payer);
    res.json({
      kind: 'invoice',
      stripeLive: isLiveStripeConfigured(),
      invoice: {
        id: invoice.id,
        number: invoice.number,
        title: invoice.title,
        items: JSON.parse(String(invoice.items_json)),
        subtotalCents: invoice.subtotal_cents,
        discountCents: invoice.discount_cents,
        taxPercent: invoice.tax_percent,
        taxCents: invoice.tax_cents,
        totalCents: invoice.total_cents,
        feePayer,
        feePercent: feePayer === 'client' ? invoice.fee_percent : 0,
        feeFixedCents: feePayer === 'client' ? invoice.fee_fixed_cents : 0,
        // Never expose merchant's absorbed fee or net payout margin to public unauthenticated clients
        platformFeeCents: feePayer === 'client' ? invoice.platform_fee_cents : 0,
        clientTotalCents: invoice.client_total_cents,
        status: invoice.status,
        dueDate: invoice.due_date,
        notes: invoice.notes,
        paidAt: invoice.paid_at,
        createdAt: invoice.created_at,
        currency: invoice.default_currency,
        brandColor: invoice.brand_color,
        merchantName: invoice.merchant_name,
        merchantBusiness: invoice.merchant_business,
        merchantEmail: invoice.merchant_email,
        clientName: invoice.client_name,
        clientEmail: invoice.client_email,
        clientCompany: invoice.client_company,
        clientAddress: invoice.client_address,
        receipt: payment
          ? {
              provider: payment.provider,
              providerRef: payment.provider_ref,
              paymentMethod: payment.payment_method,
              paidAt: payment.created_at,
            }
          : null,
      },
    });
    return;
  }

  const proposal = db
    .prepare(
      `SELECT p.*,
        c.name AS client_name, c.email AS client_email, c.company AS client_company,
        u.name AS merchant_name, u.business_name AS merchant_business, u.email AS merchant_email, u.default_currency, u.brand_color
       FROM proposals p
       JOIN clients c ON c.id = p.client_id
       JOIN users u ON u.id = p.user_id
       WHERE p.portal_token = ?`
    )
    .get(token) as Record<string, unknown> | undefined;

  if (proposal) {
    let depositInvoiceToken: string | null = null;
    if (proposal.converted_invoice_id) {
      const linked = db
        .prepare('SELECT portal_token FROM invoices WHERE id = ?')
        .get(String(proposal.converted_invoice_id)) as { portal_token: string } | undefined;
      depositInvoiceToken = linked?.portal_token ?? null;
    }

    res.json({
      kind: 'proposal',
      stripeLive: isLiveStripeConfigured(),
      proposal: {
        id: proposal.id,
        number: proposal.number,
        title: proposal.title,
        summary: proposal.summary,
        scope: proposal.scope,
        items: JSON.parse(String(proposal.items_json)),
        subtotalCents: proposal.subtotal_cents,
        depositPercent: proposal.deposit_percent,
        taxPercent: proposal.tax_percent,
        totalCents: proposal.total_cents,
        status: proposal.status,
        validUntil: proposal.valid_until,
        signatureName: proposal.signature_name,
        signatureDate: proposal.signature_date,
        depositInvoiceToken,
        currency: proposal.default_currency,
        brandColor: proposal.brand_color,
        merchantName: proposal.merchant_name,
        merchantBusiness: proposal.merchant_business,
        merchantEmail: proposal.merchant_email,
        clientName: proposal.client_name,
        clientEmail: proposal.client_email,
        clientCompany: proposal.client_company,
        createdAt: proposal.created_at,
      },
    });
    return;
  }

  res.status(404).json({ error: 'This client portal link is invalid or has expired' });
});

const acceptSchema = z
  .object({
    signatureName: z.string().trim().min(2).max(120),
  })
  .strict();

router.post('/:token/accept', (req, res) => {
  const token = String(req.params.token || '');
  if (!TOKEN_REGEX.test(token)) {
    res.status(404).json({ error: 'Proposal not found' });
    return;
  }

  const parsed = acceptSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please type your full legal name to sign this proposal' });
    return;
  }

  try {
    const result = withTransaction(() => {
      const proposal = db
        .prepare('SELECT * FROM proposals WHERE portal_token = ?')
        .get(token) as Record<string, unknown> | undefined;
      if (!proposal) {
        return { errorStatus: 404, error: 'Proposal not found' } as const;
      }
      if (proposal.status === 'accepted' || proposal.converted_invoice_id) {
        return { errorStatus: 409, error: 'This proposal has already been signed and accepted' } as const;
      }

      const now = new Date().toISOString();
      const userId = String(proposal.user_id);
      const user = db
        .prepare('SELECT tier, invoice_prefix, default_fee_payer FROM users WHERE id = ?')
        .get(userId) as { tier: string; invoice_prefix: string; default_fee_payer: 'client' | 'merchant' };

      const tier = getFeeTier(user.tier);
      const depositPercent = Number(proposal.deposit_percent || 0);
      const isDeposit = depositPercent > 0 && depositPercent < 100;
      const rawItems = JSON.parse(String(proposal.items_json)) as Array<{
        description: string;
        quantity: number;
        unitPriceCents: number;
      }>;

      const invoiceItems = isDeposit
        ? [
            {
              description: `${depositPercent}% Booking Deposit — ${String(proposal.title)}`,
              quantity: 1,
              unitPriceCents: Math.round((Number(proposal.subtotal_cents) * depositPercent) / 100),
            },
          ]
        : rawItems;

      const calc = calculateCommission(invoiceItems, 0, Number(proposal.tax_percent || 0), user.default_fee_payer, {
        percentRate: tier.percent_rate,
        fixedFeeCents: tier.fixed_fee_cents,
      });

      const invCount = (db.prepare('SELECT COUNT(*) AS count FROM invoices WHERE user_id = ?').get(userId) as { count: number }).count;
      const invNumber = `${user.invoice_prefix}-${1001 + invCount}`;
      const invId = uid('inv');
      const invToken = portalToken();
      const dueDate = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);

      const updateRes = db
        .prepare(
          `UPDATE proposals
           SET status = 'accepted', signature_name = ?, signature_date = ?, converted_invoice_id = ?, updated_at = ?
           WHERE id = ? AND status != 'accepted' AND converted_invoice_id IS NULL`
        )
        .run(parsed.data.signatureName, now, invId, now, String(proposal.id));

      if (updateRes.changes !== 1) {
        return { errorStatus: 409, error: 'This proposal has already been signed and accepted' } as const;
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
        isDeposit ? `${String(proposal.title)} (${depositPercent}% Deposit)` : String(proposal.title),
        JSON.stringify(invoiceItems),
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
        `Auto-generated upon e-signature of ${String(proposal.number)} by ${parsed.data.signatureName}.`,
        invToken,
        now,
        now
      );

      logActivity(
        userId,
        'proposal',
        `${parsed.data.signatureName} signed ${String(proposal.number)} — generated ${invNumber}`,
        'proposal',
        String(proposal.id)
      );

      logSecurityEvent({
        userId,
        event: 'proposal_signed',
        severity: 'info',
        details: `${parsed.data.signatureName} e-signed ${String(proposal.number)} -> ${invNumber}`,
        ip: req.ip,
        userAgent: req.get('user-agent'),
      });

      return { ok: true as const, invoiceToken: invToken, invoiceNumber: invNumber };
    });

    if ('error' in result && result.error) {
      res.status(result.errorStatus ?? 400).json({ error: result.error });
      return;
    }

    res.json(result);
  } catch (err) {
    console.error('[portal accept error]', err);
    res.status(500).json({ error: 'Unable to complete signature right now. Please try again.' });
  }
});

const paySchema = z
  .object({
    paymentMethod: z.enum(['card', 'ach', 'apple_pay']).default('card'),
    cardLast4: z.string().regex(/^\d{4}$/).optional(),
  })
  .strict();

router.post('/:token/pay', async (req, res) => {
  const token = String(req.params.token || '');
  if (!TOKEN_REGEX.test(token)) {
    res.status(404).json({ error: 'Invoice not found' });
    return;
  }

  const parsed = paySchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid payment method selection' });
    return;
  }

  const invoice = db
    .prepare(
      `SELECT i.*, u.default_currency, c.company AS client_company, c.name AS client_name
       FROM invoices i
       JOIN users u ON u.id = i.user_id
       JOIN clients c ON c.id = i.client_id
       WHERE i.portal_token = ?`
    )
    .get(token) as Record<string, unknown> | undefined;

  if (!invoice) {
    res.status(404).json({ error: 'Invoice not found' });
    return;
  }
  if (invoice.status === 'paid') {
    res.status(409).json({ error: 'This invoice has already been paid' });
    return;
  }

  try {
    // Strictly charge the DB-stored authoritative totals — NEVER trust client-supplied amounts
    const charge = await processInvoicePayment({
      invoiceId: String(invoice.id),
      invoiceNumber: String(invoice.number),
      amountCents: Number(invoice.client_total_cents),
      platformFeeCents: Number(invoice.platform_fee_cents),
      currency: String(invoice.default_currency),
      paymentMethod: parsed.data.paymentMethod,
      cardLast4: parsed.data.cardLast4,
    });

    const now = new Date().toISOString();
    const payId = uid('pay');

    const committed = withTransaction(() => {
      const updated = db
        .prepare(`UPDATE invoices SET status = 'paid', paid_at = ?, updated_at = ? WHERE id = ? AND status != 'paid'`)
        .run(now, now, String(invoice.id));

      if (updated.changes !== 1) {
        return false;
      }

      db.prepare(
        `INSERT INTO payments (id, user_id, invoice_id, client_id, provider, provider_ref, payment_method, gross_amount_cents, platform_fee_cents, net_payout_cents, fee_payer, status, payout_status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'succeeded', 'pending', ?)`
      ).run(
        payId,
        String(invoice.user_id),
        String(invoice.id),
        String(invoice.client_id),
        charge.provider,
        charge.providerRef,
        charge.paymentMethodLabel,
        Number(invoice.client_total_cents),
        Number(invoice.platform_fee_cents),
        Number(invoice.net_payout_cents),
        String(invoice.fee_payer),
        now
      );

      const netDollars = (Number(invoice.net_payout_cents) / 100).toFixed(2);
      logActivity(
        String(invoice.user_id),
        'payment',
        `${String(invoice.client_company || invoice.client_name)} paid ${String(invoice.number)} ($${netDollars} net payout)`,
        'invoice',
        String(invoice.id)
      );

      logSecurityEvent({
        userId: String(invoice.user_id),
        event: 'payment_captured',
        severity: 'info',
        details: `Captured ${String(invoice.number)} (${charge.providerRef}) via ${charge.paymentMethodLabel}`,
        ip: req.ip,
        userAgent: req.get('user-agent'),
      });

      return true;
    });

    if (!committed) {
      res.status(409).json({ error: 'This invoice has already been paid' });
      return;
    }

    res.json({
      ok: true,
      receipt: {
        id: payId,
        provider: charge.provider,
        providerRef: charge.providerRef,
        paymentMethod: charge.paymentMethodLabel,
        grossAmountCents: Number(invoice.client_total_cents),
        paidAt: now,
      },
    });
  } catch (err) {
    console.error('[portal payment error]', err);
    res.status(502).json({ error: 'Payment processing is temporarily unavailable. No charge was recorded.' });
  }
});

export default router;
