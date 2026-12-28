import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { config } from './config.js';
import { calculateCommission } from './fees.js';

fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });

export const db = new DatabaseSync(config.dbPath);

// Enable WAL mode & foreign keys for reliability
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function uid(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function portalToken(): string {
  return crypto.randomBytes(16).toString('base64url');
}

export function withTransaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

export function logSecurityEvent(params: {
  userId?: string | null;
  event: string;
  severity?: 'info' | 'warning' | 'critical';
  details: string;
  ip?: string;
  userAgent?: string;
}): void {
  try {
    db.prepare(
      `INSERT INTO security_audit_logs (id, user_id, event, severity, details, ip, user_agent, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      uid('sec'),
      params.userId ?? null,
      params.event,
      params.severity ?? 'info',
      params.details.slice(0, 500),
      (params.ip ?? '').slice(0, 80),
      (params.userAgent ?? '').slice(0, 240),
      new Date().toISOString()
    );
  } catch {
    // Audit log failure must never crash primary request handling
  }
}

export function logActivity(
  userId: string,
  type: string,
  message: string,
  entityType?: string,
  entityId?: string
): void {
  db.prepare(
    `INSERT INTO activity_logs (id, user_id, type, message, entity_type, entity_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(uid('act'), userId, type, message, entityType ?? null, entityId ?? null, new Date().toISOString());
}

export interface FeeTierRow {
  id: string;
  label: string;
  percent_rate: number;
  fixed_fee_cents: number;
  min_monthly_volume_cents: number;
  description: string;
  updated_at: string;
}

export function getFeeTier(tierId: string): FeeTierRow {
  const row = db
    .prepare('SELECT * FROM fee_tiers WHERE id = ?')
    .get(tierId) as unknown as FeeTierRow | undefined;
  if (row) return row;
  return db.prepare('SELECT * FROM fee_tiers WHERE id = ?').get('standard') as unknown as FeeTierRow;
}

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS fee_tiers (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      percent_rate REAL NOT NULL,
      fixed_fee_cents INTEGER NOT NULL,
      min_monthly_volume_cents INTEGER NOT NULL DEFAULT 0,
      description TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      business_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'merchant',
      tier TEXT NOT NULL DEFAULT 'standard',
      default_currency TEXT NOT NULL DEFAULT 'USD',
      invoice_prefix TEXT NOT NULL DEFAULT 'INV',
      default_fee_payer TEXT NOT NULL DEFAULT 'client',
      brand_color TEXT NOT NULL DEFAULT '#0d9488',
      token_version INTEGER NOT NULL DEFAULT 1,
      failed_login_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      password_changed_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS security_audit_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      event TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'info',
      details TEXT NOT NULL,
      ip TEXT NOT NULL DEFAULT '',
      user_agent TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS clients (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      company TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS proposals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      client_id TEXT NOT NULL,
      number TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      scope TEXT NOT NULL DEFAULT '',
      items_json TEXT NOT NULL,
      subtotal_cents INTEGER NOT NULL,
      deposit_percent INTEGER NOT NULL DEFAULT 30,
      tax_percent REAL NOT NULL DEFAULT 0,
      total_cents INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft',
      portal_token TEXT UNIQUE NOT NULL,
      valid_until TEXT NOT NULL,
      signature_name TEXT,
      signature_date TEXT,
      converted_invoice_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      client_id TEXT NOT NULL,
      proposal_id TEXT,
      number TEXT NOT NULL,
      title TEXT NOT NULL,
      items_json TEXT NOT NULL,
      subtotal_cents INTEGER NOT NULL,
      discount_cents INTEGER NOT NULL DEFAULT 0,
      tax_percent REAL NOT NULL DEFAULT 0,
      tax_cents INTEGER NOT NULL DEFAULT 0,
      total_cents INTEGER NOT NULL,
      fee_payer TEXT NOT NULL DEFAULT 'client',
      fee_percent REAL NOT NULL,
      fee_fixed_cents INTEGER NOT NULL,
      platform_fee_cents INTEGER NOT NULL,
      client_total_cents INTEGER NOT NULL,
      net_payout_cents INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft',
      due_date TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      portal_token TEXT UNIQUE NOT NULL,
      paid_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      invoice_id TEXT NOT NULL,
      client_id TEXT NOT NULL,
      provider TEXT NOT NULL,
      provider_ref TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      gross_amount_cents INTEGER NOT NULL,
      platform_fee_cents INTEGER NOT NULL,
      net_payout_cents INTEGER NOT NULL,
      fee_payer TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'succeeded',
      payout_status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL,
      paid_out_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE,
      FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      message TEXT NOT NULL,
      entity_type TEXT,
      entity_id TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  // Safe idempotent column migrations for existing local SQLite databases
  const userCols = db.prepare(`PRAGMA table_info(users)`).all() as Array<{ name: string }>;
  const colNames = new Set(userCols.map((c) => c.name));
  if (!colNames.has('token_version')) {
    db.exec('ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1;');
  }
  if (!colNames.has('failed_login_attempts')) {
    db.exec('ALTER TABLE users ADD COLUMN failed_login_attempts INTEGER NOT NULL DEFAULT 0;');
  }
  if (!colNames.has('locked_until')) {
    db.exec('ALTER TABLE users ADD COLUMN locked_until TEXT;');
  }
  if (!colNames.has('password_changed_at')) {
    db.exec('ALTER TABLE users ADD COLUMN password_changed_at TEXT;');
  }

  const tierCount = (db.prepare('SELECT COUNT(*) as count FROM fee_tiers').get() as { count: number }).count;
  if (tierCount === 0) {
    const now = new Date().toISOString();
    const insertTier = db.prepare(
      `INSERT INTO fee_tiers (id, label, percent_rate, fixed_fee_cents, min_monthly_volume_cents, description, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    insertTier.run(
      'standard',
      'Starter (Pay-as-you-earn)',
      2.9,
      30,
      0,
      '$0/month forever. Ideal for freelancers and solo studios.',
      now
    );
    insertTier.run(
      'growth',
      'Growth Studio',
      2.2,
      25,
      1000000,
      'Lower transaction fee unlocked at $10k/mo processed volume.',
      now
    );
    insertTier.run(
      'pro',
      'Agency Scale',
      1.5,
      20,
      5000000,
      'Best margin for high-volume agencies processing $50k+/mo.',
      now
    );
  }

  const userCount = (db.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number }).count;
  if (userCount === 0) {
    seedDemoData();
  }
}

function monthsAgoIso(monthsAgo: number, day = 14): string {
  const d = new Date();
  d.setUTCMonth(d.getUTCMonth() - monthsAgo);
  d.setUTCDate(day);
  return d.toISOString();
}

function daysFromNowDate(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function seedDemoData(): void {
  const demoHash = bcrypt.hashSync('demo1234', 10);
  const adminHash = bcrypt.hashSync('admin1234', 10);
  const now = new Date().toISOString();

  const insertUser = db.prepare(
    `INSERT INTO users (id, email, password_hash, name, business_name, role, tier, default_currency, invoice_prefix, default_fee_payer, brand_color, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const alexId = 'usr_alex_demo';
  const mayaId = 'usr_maya_demo';
  const adminId = 'usr_admin_demo';

  insertUser.run(
    alexId,
    'alex@brightstudio.co',
    demoHash,
    'Alex Rivera',
    'Bright Studio Design',
    'merchant',
    'standard',
    'USD',
    'INV',
    'client',
    '#0d9488',
    monthsAgoIso(5, 2)
  );
  insertUser.run(
    mayaId,
    'maya@pixelcraft.dev',
    demoHash,
    'Maya Chen',
    'PixelCraft Engineering',
    'merchant',
    'growth',
    'USD',
    'PX',
    'merchant',
    '#0f766e',
    monthsAgoIso(4, 8)
  );
  insertUser.run(
    adminId,
    'admin@ledgerflow.io',
    adminHash,
    'Jordan Ellis',
    'LedgerFlow Platform',
    'admin',
    'pro',
    'USD',
    'LF',
    'client',
    '#0f172a',
    monthsAgoIso(6, 1)
  );

  // Clients for Alex
  const insertClient = db.prepare(
    `INSERT INTO clients (id, user_id, name, email, company, phone, address, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const c1 = 'cli_acme';
  const c2 = 'cli_northstar';
  const c3 = 'cli_kestrel';
  const c4 = 'cli_verve';
  const c5 = 'cli_lumen';

  insertClient.run(c1, alexId, 'Elena Vance', 'elena@acmelabs.io', 'Acme Labs', '+1 (415) 555-0142', '548 Market St, San Francisco, CA', 'Series A product startup — fast Net-7 payer.', monthsAgoIso(5, 4));
  insertClient.run(c2, alexId, 'Marcus Thorne', 'marcus@northstarhealth.com', 'Northstar Health', '+1 (617) 555-0198', '200 Clarendon St, Boston, MA', 'Monthly brand & web retainer.', monthsAgoIso(4, 10));
  insertClient.run(c3, alexId, 'Priya Nair', 'priya@kestrelshop.com', 'Kestrel Commerce', '+1 (212) 555-0164', '114 Crosby St, New York, NY', 'Checkout redesign & CRO sprint.', monthsAgoIso(3, 6));
  insertClient.run(c4, alexId, 'David Kim', 'david@vervearch.co', 'Verve Architecture', '+1 (312) 555-0117', '320 N Michigan Ave, Chicago, IL', 'Portfolio website refresh.', monthsAgoIso(2, 12));
  insertClient.run(c5, alexId, 'Sofia Lindqvist', 'sofia@lumenai.dev', 'Lumen AI', '+1 (206) 555-0183', '400 Pine St, Seattle, WA', 'New inbound enterprise lead.', monthsAgoIso(0, 15));

  // Client for Maya
  const m1 = 'cli_orbital';
  insertClient.run(m1, mayaId, 'Liam O’Connor', 'liam@orbitalcloud.io', 'Orbital Cloud', '+1 (512) 555-0133', '600 Congress Ave, Austin, TX', 'API & dashboard engineering retainer.', monthsAgoIso(3, 2));

  // Proposals for Alex
  const insertProposal = db.prepare(
    `INSERT INTO proposals (id, user_id, client_id, number, title, summary, scope, items_json, subtotal_cents, deposit_percent, tax_percent, total_cents, status, portal_token, valid_until, signature_name, signature_date, converted_invoice_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const p1Items = [
    { description: 'Design System & Token Library', quantity: 1, unitPriceCents: 450000 },
    { description: 'Marketing Site Redesign (8 pages)', quantity: 1, unitPriceCents: 600000 },
  ];
  insertProposal.run(
    'prop_acme_redesign',
    alexId,
    c1,
    'PROP-101',
    'Acme Labs Web & Design System',
    'Complete visual overhaul and Figma-to-React component library ahead of Series A launch.',
    'Phase 1: Discovery & typography/color tokens.\nPhase 2: 8 responsive templates & interactive states.\nPhase 3: Developer handoff & QA support.',
    JSON.stringify(p1Items),
    1050000,
    40,
    0,
    1050000,
    'accepted',
    'prop-acme-demo',
    daysFromNowDate(15),
    'Elena Vance',
    monthsAgoIso(2, 5),
    'inv_acme_04',
    monthsAgoIso(2, 3),
    monthsAgoIso(2, 5)
  );

  const p2Items = [
    { description: 'AI Workspace UX Architecture', quantity: 1, unitPriceCents: 380000 },
    { description: 'Interactive Prototype & User Testing', quantity: 1, unitPriceCents: 240000 },
    { description: 'Production Component Specs', quantity: 1, unitPriceCents: 180000 },
  ];
  insertProposal.run(
    'prop_lumen_ux',
    alexId,
    c5,
    'PROP-102',
    'Lumen AI Product Onboarding Sprint',
    'Streamline onboarding activation and design a high-converting billing portal experience.',
    'Weekly async Loom updates + two live review sessions. 30% booking deposit secures the sprint start date.',
    JSON.stringify(p2Items),
    800000,
    30,
    0,
    800000,
    'sent',
    'prop-lumen-demo',
    daysFromNowDate(21),
    null,
    null,
    null,
    monthsAgoIso(0, 12),
    monthsAgoIso(0, 12)
  );

  const p3Items = [
    { description: 'Quarterly Brand Asset Expansion', quantity: 1, unitPriceCents: 320000 },
    { description: 'Landing Page Conversion Audit', quantity: 1, unitPriceCents: 150000 },
  ];
  insertProposal.run(
    'prop_verve_q1',
    alexId,
    c4,
    'PROP-103',
    'Verve Architecture Q1 Brand Refresh',
    'Editorial photography direction, updated web case studies, and lead inquiry funnel.',
    'Includes two revision rounds per milestone and source Figma delivery.',
    JSON.stringify(p3Items),
    470000,
    50,
    0,
    470000,
    'draft',
    'prop-verve-demo',
    daysFromNowDate(30),
    null,
    null,
    null,
    now,
    now
  );

  // Invoices & Payments
  const insertInvoice = db.prepare(
    `INSERT INTO invoices (id, user_id, client_id, proposal_id, number, title, items_json, subtotal_cents, discount_cents, tax_percent, tax_cents, total_cents, fee_payer, fee_percent, fee_fixed_cents, platform_fee_cents, client_total_cents, net_payout_cents, status, due_date, notes, portal_token, paid_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertPayment = db.prepare(
    `INSERT INTO payments (id, user_id, invoice_id, client_id, provider, provider_ref, payment_method, gross_amount_cents, platform_fee_cents, net_payout_cents, fee_payer, status, payout_status, created_at, paid_out_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const standardRule = { percentRate: 2.9, fixedFeeCents: 30 };
  const growthRule = { percentRate: 2.2, fixedFeeCents: 25 };

  const seedPaidInvoice = (params: {
    id: string;
    userId: string;
    clientId: string;
    proposalId?: string;
    number: string;
    title: string;
    items: Array<{ description: string; quantity: number; unitPriceCents: number }>;
    discountCents?: number;
    taxPercent?: number;
    feePayer: 'client' | 'merchant';
    rule: { percentRate: number; fixedFeeCents: number };
    monthsAgo: number;
    day: number;
    token: string;
    method: string;
    payoutStatus: 'paid_out' | 'pending';
  }) => {
    const calc = calculateCommission(
      params.items,
      params.discountCents ?? 0,
      params.taxPercent ?? 0,
      params.feePayer,
      params.rule
    );
    const createdAt = monthsAgoIso(params.monthsAgo, Math.max(1, params.day - 5));
    const paidAt = monthsAgoIso(params.monthsAgo, params.day);
    const dueDate = createdAt.slice(0, 10);

    insertInvoice.run(
      params.id,
      params.userId,
      params.clientId,
      params.proposalId ?? null,
      params.number,
      params.title,
      JSON.stringify(params.items),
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
      'paid',
      dueDate,
      'Thank you for your business! Paid securely via LedgerFlow.',
      params.token,
      paidAt,
      createdAt,
      paidAt
    );

    insertPayment.run(
      uid('pay'),
      params.userId,
      params.id,
      params.clientId,
      'simulated_stripe',
      `ch_sim_${crypto.randomBytes(6).toString('hex')}`,
      params.method,
      calc.clientTotalCents,
      calc.platformFeeCents,
      calc.netPayoutCents,
      calc.feePayer,
      'succeeded',
      params.payoutStatus,
      paidAt,
      params.payoutStatus === 'paid_out' ? paidAt : null
    );
  };

  seedPaidInvoice({
    id: 'inv_acme_01',
    userId: alexId,
    clientId: c1,
    number: 'INV-1001',
    title: 'Brand Identity Discovery',
    items: [{ description: 'Brand Positioning & Visual Direction', quantity: 1, unitPriceCents: 320000 }],
    feePayer: 'client',
    rule: standardRule,
    monthsAgo: 4,
    day: 12,
    token: 'inv-1001-demo',
    method: 'Visa •••• 4242',
    payoutStatus: 'paid_out',
  });

  seedPaidInvoice({
    id: 'inv_ns_02',
    userId: alexId,
    clientId: c2,
    number: 'INV-1002',
    title: 'Northstar Web Retainer — Month 1',
    items: [{ description: 'Design & Optimization Retainer', quantity: 1, unitPriceCents: 450000 }],
    feePayer: 'merchant',
    rule: standardRule,
    monthsAgo: 3,
    day: 15,
    token: 'inv-1002-demo',
    method: 'ACH Bank Transfer •••• 6789',
    payoutStatus: 'paid_out',
  });

  seedPaidInvoice({
    id: 'inv_kestrel_03',
    userId: alexId,
    clientId: c3,
    number: 'INV-1003',
    title: 'Checkout UX Audit & Sprint',
    items: [
      { description: 'Funnel Diagnostics & Heatmaps', quantity: 1, unitPriceCents: 180000 },
      { description: 'High-Converting Checkout Flows', quantity: 1, unitPriceCents: 360000 },
    ],
    feePayer: 'client',
    rule: standardRule,
    monthsAgo: 2,
    day: 18,
    token: 'inv-1003-demo',
    method: 'Mastercard •••• 8821',
    payoutStatus: 'paid_out',
  });

  seedPaidInvoice({
    id: 'inv_acme_04',
    userId: alexId,
    clientId: c1,
    proposalId: 'prop_acme_redesign',
    number: 'INV-1004',
    title: 'Acme Labs Deposit (40%)',
    items: [{ description: '40% Booking Deposit — Web & Design System', quantity: 1, unitPriceCents: 420000 }],
    feePayer: 'client',
    rule: standardRule,
    monthsAgo: 1,
    day: 10,
    token: 'inv-1004-demo',
    method: 'Visa •••• 4242',
    payoutStatus: 'paid_out',
  });

  seedPaidInvoice({
    id: 'inv_ns_05',
    userId: alexId,
    clientId: c2,
    number: 'INV-1005',
    title: 'Northstar Web Retainer — Current',
    items: [
      { description: 'Monthly Design Retainer', quantity: 1, unitPriceCents: 450000 },
      { description: 'Investor Deck Polish', quantity: 1, unitPriceCents: 140000 },
    ],
    feePayer: 'client',
    rule: standardRule,
    monthsAgo: 0,
    day: 8,
    token: 'inv-1005-demo',
    method: 'Apple Pay (Express)',
    payoutStatus: 'pending',
  });

  // Open Sent Invoice (ready to test checkout in Public Client Portal!)
  const openItems = [
    { description: 'Design System Final Delivery (Balance)', quantity: 1, unitPriceCents: 380000 },
    { description: 'React Component QA & Handoff', quantity: 12, unitPriceCents: 15000 },
  ];
  const openCalc = calculateCommission(openItems, 20000, 0, 'client', standardRule);
  insertInvoice.run(
    'inv_acme_open',
    alexId,
    c1,
    null,
    'INV-1006',
    'Acme Labs — Final Milestone Balance',
    JSON.stringify(openItems),
    openCalc.subtotalCents,
    openCalc.discountCents,
    openCalc.taxPercent,
    openCalc.taxCents,
    openCalc.totalCents,
    openCalc.feePayer,
    openCalc.feePercent,
    openCalc.feeFixedCents,
    openCalc.platformFeeCents,
    openCalc.clientTotalCents,
    openCalc.netPayoutCents,
    'sent',
    daysFromNowDate(10),
    'Pay online instantly using card, ACH, or Apple Pay. Receipt issued immediately.',
    'inv-1006-demo',
    null,
    monthsAgoIso(0, 14),
    monthsAgoIso(0, 14)
  );

  // Overdue Invoice
  const overdueItems = [{ description: 'Portfolio Wireframes & Moodboards', quantity: 1, unitPriceCents: 220000 }];
  const overdueCalc = calculateCommission(overdueItems, 0, 0, 'merchant', standardRule);
  insertInvoice.run(
    'inv_verve_overdue',
    alexId,
    c4,
    null,
    'INV-1007',
    'Verve Architecture — Phase 1',
    JSON.stringify(overdueItems),
    overdueCalc.subtotalCents,
    0,
    0,
    0,
    overdueCalc.totalCents,
    overdueCalc.feePayer,
    overdueCalc.feePercent,
    overdueCalc.feeFixedCents,
    overdueCalc.platformFeeCents,
    overdueCalc.clientTotalCents,
    overdueCalc.netPayoutCents,
    'overdue',
    daysFromNowDate(-8),
    'Friendly reminder: payment is past due.',
    'inv-1007-demo',
    null,
    monthsAgoIso(1, 5),
    monthsAgoIso(1, 5)
  );

  // Second merchant invoices (for realistic multi-tenant Platform Admin Revenue Console)
  seedPaidInvoice({
    id: 'inv_maya_01',
    userId: mayaId,
    clientId: m1,
    number: 'PX-2001',
    title: 'Orbital Cloud API Integration',
    items: [{ description: 'Backend Node.js & Billing Engine', quantity: 1, unitPriceCents: 840000 }],
    feePayer: 'merchant',
    rule: growthRule,
    monthsAgo: 2,
    day: 20,
    token: 'px-2001-demo',
    method: 'ACH Bank Transfer •••• 9104',
    payoutStatus: 'paid_out',
  });

  seedPaidInvoice({
    id: 'inv_maya_02',
    userId: mayaId,
    clientId: m1,
    number: 'PX-2002',
    title: 'Orbital Cloud Dashboard v2',
    items: [{ description: 'React Analytics & Permissions', quantity: 1, unitPriceCents: 960000 }],
    feePayer: 'client',
    rule: growthRule,
    monthsAgo: 1,
    day: 22,
    token: 'px-2002-demo',
    method: 'Visa •••• 1111',
    payoutStatus: 'pending',
  });

  // Activity feed for Alex
  logActivity(alexId, 'payment', 'Northstar Health paid INV-1005 ($5,900.00 net payout)', 'invoice', 'inv_ns_05');
  logActivity(alexId, 'invoice', 'Sent INV-1006 ($5,400.00) to Acme Labs', 'invoice', 'inv_acme_open');
  logActivity(alexId, 'proposal', 'Sent PROP-102 ($8,000.00) to Lumen AI — awaiting e-signature', 'proposal', 'prop_lumen_ux');
  logActivity(alexId, 'proposal', 'Elena Vance signed & accepted PROP-101', 'proposal', 'prop_acme_redesign');
}
