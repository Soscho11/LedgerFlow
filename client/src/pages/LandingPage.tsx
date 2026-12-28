import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  FileSignature,
  Receipt,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  CreditCard,
  ExternalLink,
  Zap,
} from 'lucide-react';
import { BrandLogo } from '../components/Layout';
import { apiRequest } from '../lib/api';
import { formatMoney } from '../lib/format';
import type { FeeTier } from '../types';

export function LandingPage() {
  const [tiers, setTiers] = useState<FeeTier[]>([
    {
      id: 'standard',
      label: 'Starter (Pay-as-you-earn)',
      percentRate: 2.9,
      fixedFeeCents: 30,
      minMonthlyVolumeCents: 0,
      description: '$0/month forever. Ideal for freelancers and solo studios.',
    },
    {
      id: 'growth',
      label: 'Growth Studio',
      percentRate: 2.2,
      fixedFeeCents: 25,
      minMonthlyVolumeCents: 1000000,
      description: 'Lower transaction fee unlocked at $10k/mo processed volume.',
    },
    {
      id: 'pro',
      label: 'Agency Scale',
      percentRate: 1.5,
      fixedFeeCents: 20,
      minMonthlyVolumeCents: 5000000,
      description: 'Best margin for high-volume agencies processing $50k+/mo.',
    },
  ]);

  const [monthlyVolume, setMonthlyVolume] = useState(25000);
  const [avgInvoice, setAvgInvoice] = useState(2500);
  const [feePayer, setFeePayer] = useState<'client' | 'merchant'>('client');

  useEffect(() => {
    apiRequest<{ tiers: FeeTier[] }>('/api/auth/tiers')
      .then((res) => {
        if (res.tiers?.length) setTiers(res.tiers);
      })
      .catch(() => {
        // Keep defaults if API isn't started yet
      });
  }, []);

  // Determine applicable tier from volume
  const activeTier =
    monthlyVolume >= 50000
      ? tiers.find((t) => t.id === 'pro') || tiers[tiers.length - 1]
      : monthlyVolume >= 10000
      ? tiers.find((t) => t.id === 'growth') || tiers[1] || tiers[0]
      : tiers.find((t) => t.id === 'standard') || tiers[0];

  const txCount = Math.max(1, Math.round(monthlyVolume / Math.max(100, avgInvoice)));
  const monthlyFeeDollars =
    (monthlyVolume * activeTier.percentRate) / 100 + txCount * (activeTier.fixedFeeCents / 100);
  const merchantKeeps = feePayer === 'client' ? monthlyVolume : monthlyVolume - monthlyFeeDollars;
  const annualPlatformRevenue = monthlyFeeDollars * 12;

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-100 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/">
            <BrandLogo />
          </Link>
          <nav className="hidden items-center gap-7 text-sm font-medium text-slate-600 md:flex">
            <a href="#features" className="hover:text-slate-900">Features</a>
            <a href="#calculator" className="hover:text-slate-900">Revenue Calculator</a>
            <a href="#pricing" className="hover:text-slate-900">Pricing</a>
            <Link to="/portal/inv-1006-demo" className="inline-flex items-center gap-1 text-brand-700 hover:text-brand-800">
              Live Client Portal
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </nav>
          <div className="flex items-center gap-3">
            <Link
              to="/login"
              className="rounded-lg px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
            >
              Sign in
            </Link>
            <Link
              to="/register"
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
            >
              Start free
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden border-b border-slate-100 bg-gradient-to-b from-slate-50/70 to-white">
        <div className="mx-auto max-w-7xl px-4 pb-20 pt-16 sm:px-6 lg:px-8 lg:pt-24">
          <div className="mx-auto max-w-3xl text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3.5 py-1 text-xs font-semibold text-brand-800">
              <Sparkles className="h-3.5 w-3.5" />
              $0/month software — we only earn when you get paid
            </div>
            <h1 className="mt-6 text-4xl font-extrabold tracking-tight text-slate-950 sm:text-6xl">
              Proposals, invoices & payouts in one <span className="text-brand-600">profitable</span> client portal.
            </h1>
            <p className="mt-6 text-lg leading-relaxed text-slate-600">
              Send e-signable proposals with instant booking deposits, automate client invoices, and collect online payments with optional fee pass-through — zero monthly subscription required.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link
                to="/register"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700 sm:w-auto"
              >
                Create free workspace
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/portal/inv-1006-demo"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-6 py-3.5 text-sm font-semibold text-slate-800 transition hover:bg-slate-50 sm:w-auto"
              >
                Try interactive client checkout
                <ExternalLink className="h-4 w-4 text-slate-400" />
              </Link>
            </div>
            <p className="mt-4 text-xs text-slate-500">
              Includes pre-loaded demo data · Try Merchant & Platform Admin consoles with 1 click on Sign In
            </p>
          </div>

          {/* Product Preview Card */}
          <div className="mx-auto mt-14 max-w-5xl rounded-2xl border border-slate-200 bg-white p-2 shadow-xl shadow-slate-200/60">
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-6 sm:p-8">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Invoice Face Value</p>
                  <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">$5,400.00</p>
                  <p className="mt-1 text-xs text-emerald-700">Acme Labs · INV-1006</p>
                </div>
                <div className="rounded-xl border border-brand-200 bg-brand-50/60 p-5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">Booking Commission</p>
                  <p className="mt-2 text-2xl font-bold text-brand-900 tabular-nums">+$161.59</p>
                  <p className="mt-1 text-xs text-brand-700">2.9% + $0.30 · Auto-split</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Merchant Net Payout</p>
                  <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">$5,400.00</p>
                  <p className="mt-1 text-xs text-slate-500">Client covers processing fee</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-sm font-semibold uppercase tracking-wider text-brand-600">Built to convert & monetize</p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">
            Every workflow turns signed work into settled revenue.
          </h2>
        </div>

        <div className="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: FileSignature,
              title: 'Proposals with E-Sign',
              desc: 'Send scoped proposals with booking deposits. One signature auto-generates the deposit invoice.',
            },
            {
              icon: Receipt,
              title: 'Smart Commission Invoices',
              desc: 'Toggle whether the client absorbs the fee or you do, with exact integer-cent math and tax.',
            },
            {
              icon: CreditCard,
              title: 'Public Client Portal',
              desc: 'Branded share links require zero client login. Supports card, ACH, Apple Pay & instant receipts.',
            },
            {
              icon: ShieldCheck,
              title: 'Platform Admin Revenue',
              desc: 'Track total GMV, earned commissions, merchant tiers, and release pending payouts from one console.',
            },
          ].map((f) => {
            const Icon = f.icon;
            return (
              <div
                key={f.title}
                className="rounded-2xl border border-slate-200 bg-white p-6 transition hover:border-brand-300"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-semibold text-slate-900">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{f.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Interactive Profit & Commission Calculator */}
      <section id="calculator" className="border-y border-slate-200 bg-slate-50 py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid items-center gap-12 lg:grid-cols-2">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-semibold text-brand-700 ring-1 ring-slate-200">
                <TrendingUp className="h-3.5 w-3.5" />
                Interactive Commission Simulator
              </div>
              <h2 className="mt-4 text-3xl font-bold tracking-tight text-slate-950">
                See how fast transaction fees compound into recurring profit.
              </h2>
              <p className="mt-4 text-slate-600">
                Unlike flat SaaS subscriptions that cap your upside, LedgerFlow scales with every booked deposit and paid invoice — aligned 100% with merchant success.
              </p>

              <div className="mt-8 space-y-6 rounded-2xl border border-slate-200 bg-white p-6">
                <div>
                  <div className="flex justify-between text-sm">
                    <label className="font-medium text-slate-700">Monthly Processed Volume</label>
                    <span className="font-bold text-slate-900 tabular-nums">
                      ${monthlyVolume.toLocaleString()}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={2000}
                    max={100000}
                    step={1000}
                    value={monthlyVolume}
                    onChange={(e) => setMonthlyVolume(Number(e.target.value))}
                    className="mt-2 w-full accent-brand-600"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-sm">
                    <label className="font-medium text-slate-700">Average Invoice Size</label>
                    <span className="font-bold text-slate-900 tabular-nums">
                      ${avgInvoice.toLocaleString()}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={250}
                    max={10000}
                    step={250}
                    value={avgInvoice}
                    onChange={(e) => setAvgInvoice(Number(e.target.value))}
                    className="mt-2 w-full accent-brand-600"
                  />
                </div>

                <div>
                  <p className="text-sm font-medium text-slate-700">Fee Handling Mode</p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setFeePayer('client')}
                      className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                        feePayer === 'client'
                          ? 'border-brand-600 bg-brand-50 text-brand-800'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      Client pays fee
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
                      Merchant absorbs fee
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-900 bg-slate-950 p-8 text-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-800 pb-5">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-brand-400">
                    Active Tier
                  </p>
                  <p className="mt-1 text-lg font-bold">{activeTier.label}</p>
                </div>
                <span className="rounded-lg bg-brand-500/20 px-3 py-1.5 text-sm font-bold text-brand-300 tabular-nums">
                  {activeTier.percentRate}% + ${(activeTier.fixedFeeCents / 100).toFixed(2)}
                </span>
              </div>

              <div className="mt-6 space-y-5">
                <div className="flex items-baseline justify-between">
                  <span className="text-sm text-slate-400">Estimated monthly transactions</span>
                  <span className="text-base font-semibold tabular-nums">{txCount} invoices</span>
                </div>
                <div className="flex items-baseline justify-between">
                  <span className="text-sm text-slate-400">Merchant keeps / month</span>
                  <span className="text-xl font-bold text-white tabular-nums">
                    {formatMoney(Math.round(merchantKeeps * 100))}
                  </span>
                </div>
                <div className="flex items-baseline justify-between border-t border-slate-800 pt-5">
                  <span className="text-sm text-brand-300">Platform commission / month</span>
                  <span className="text-2xl font-bold text-brand-400 tabular-nums">
                    {formatMoney(Math.round(monthlyFeeDollars * 100))}
                  </span>
                </div>
                <div className="rounded-xl bg-slate-900 p-4 ring-1 ring-slate-800">
                  <p className="text-xs uppercase tracking-wider text-slate-400">
                    Projected Annualized Fee Revenue (Single Merchant)
                  </p>
                  <p className="mt-1 text-3xl font-extrabold text-emerald-400 tabular-nums">
                    {formatMoney(Math.round(annualPlatformRevenue * 100))} / yr
                  </p>
                  <p className="mt-2 text-xs text-slate-400">
                    Scale to 100 active studios ={' '}
                    <span className="font-semibold text-white">
                      {formatMoney(Math.round(annualPlatformRevenue * 100 * 100))}/yr
                    </span>{' '}
                    platform revenue.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-semibold uppercase tracking-wider text-brand-600">Transparent Pricing</p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">
            Zero fixed fees. Rates drop as you grow.
          </h2>
          <p className="mt-3 text-slate-600">
            Rates below are pulled live from the database and can be adjusted in real time from the Platform Admin Revenue Console.
          </p>
        </div>

        <div className="mt-12 grid gap-6 lg:grid-cols-3">
          {tiers.map((t, idx) => {
            const featured = idx === 1;
            return (
              <div
                key={t.id}
                className={`relative flex flex-col rounded-2xl border p-7 ${
                  featured
                    ? 'border-brand-600 bg-brand-50/30 shadow-lg shadow-brand-100'
                    : 'border-slate-200 bg-white'
                }`}
              >
                {featured && (
                  <span className="absolute -top-3 left-6 inline-flex items-center gap-1 rounded-full bg-brand-600 px-3 py-0.5 text-xs font-semibold text-white">
                    <Zap className="h-3 w-3" /> Most popular
                  </span>
                )}
                <h3 className="text-lg font-bold text-slate-900">{t.label}</h3>
                <p className="mt-1 text-sm text-slate-600">{t.description}</p>
                <div className="mt-6 flex items-baseline gap-1">
                  <span className="text-4xl font-extrabold tracking-tight text-slate-950 tabular-nums">
                    {t.percentRate}%
                  </span>
                  <span className="text-sm font-medium text-slate-500">
                    + ${(t.fixedFeeCents / 100).toFixed(2)} / paid invoice
                  </span>
                </div>
                <p className="mt-1 text-xs font-medium text-emerald-700">$0/month subscription fee</p>

                <ul className="mt-6 flex-1 space-y-3 text-sm text-slate-700">
                  {[
                    'Unlimited clients & proposals',
                    'E-signature & auto-deposit invoices',
                    'Optional client-pays-fee toggle',
                    'Stripe-ready instant checkout portal',
                    'Automated receipts & payout ledger',
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
                      {item}
                    </li>
                  ))}
                </ul>

                <Link
                  to="/register"
                  className={`mt-8 inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
                    featured
                      ? 'bg-brand-600 text-white hover:bg-brand-700'
                      : 'border border-slate-300 bg-white text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  Get started free
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            );
          })}
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-slate-50 py-10">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6 lg:px-8">
          <BrandLogo />
          <p className="text-xs text-slate-500">
            © {new Date().getFullYear()} LedgerFlow. Built with React, TypeScript, Tailwind CSS, Node.js, Express & SQLite.
          </p>
          <div className="flex gap-5 text-xs font-medium text-slate-600">
            <Link to="/login" className="hover:text-slate-900">Sign in</Link>
            <Link to="/portal/prop-lumen-demo" className="hover:text-slate-900">Sample Proposal</Link>
            <Link to="/portal/inv-1006-demo" className="hover:text-slate-900">Sample Invoice</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
