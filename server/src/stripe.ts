import crypto from 'node:crypto';
import { config } from './config.js';

export interface CheckoutChargeRequest {
  invoiceId: string;
  invoiceNumber: string;
  amountCents: number;
  platformFeeCents: number;
  currency: string;
  paymentMethod: 'card' | 'ach' | 'apple_pay';
  cardLast4?: string;
}

export interface CheckoutChargeResult {
  provider: 'stripe' | 'simulated_stripe';
  providerRef: string;
  paymentMethodLabel: string;
  status: 'succeeded';
}

export function isLiveStripeConfigured(): boolean {
  return Boolean(config.stripeSecretKey && config.stripeSecretKey.startsWith('sk_'));
}

/**
 * Stripe-ready payment processor adapter.
 * When STRIPE_SECRET_KEY is configured in production, swap in the official `stripe` SDK
 * Checkout Session or PaymentIntent call with `application_fee_amount: req.platformFeeCents`.
 * Without a key, runs a safe deterministic simulated charge for local demos & testing.
 */
export async function processInvoicePayment(
  req: CheckoutChargeRequest
): Promise<CheckoutChargeResult> {
  if (isLiveStripeConfigured()) {
    // Production integration hook:
    // const stripe = new Stripe(config.stripeSecretKey);
    // Use stripe.checkout.sessions.create with payment_intent_data.application_fee_amount
    throw new Error(
      'STRIPE_SECRET_KEY is set. Install the `stripe` package and enable the live Stripe Checkout call in server/src/stripe.ts.'
    );
  }

  const ref = `ch_sim_${crypto.randomBytes(8).toString('hex')}`;
  let paymentMethodLabel = 'Visa •••• 4242';
  if (req.paymentMethod === 'ach') {
    paymentMethodLabel = 'ACH Bank Transfer •••• 6789';
  } else if (req.paymentMethod === 'apple_pay') {
    paymentMethodLabel = 'Apple Pay (Express)';
  } else if (req.cardLast4 && /^\d{4}$/.test(req.cardLast4)) {
    paymentMethodLabel = `Card •••• ${req.cardLast4}`;
  }

  return {
    provider: 'simulated_stripe',
    providerRef: ref,
    paymentMethodLabel,
    status: 'succeeded',
  };
}
