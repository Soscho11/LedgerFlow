import { Router } from 'express';
import { z } from 'zod';
import { db, uid, getFeeTier, logSecurityEvent } from '../db.js';
import {
  hashPassword,
  verifyPassword,
  dummyPasswordVerify,
  signToken,
  setSessionCookie,
  clearSessionCookie,
  requireAuth,
  type AuthedRequest,
} from '../auth.js';

const router = Router();

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  business_name: string;
  role: 'merchant' | 'admin';
  tier: string;
  default_currency: string;
  invoice_prefix: string;
  default_fee_payer: 'client' | 'merchant';
  brand_color: string;
  token_version: number;
  failed_login_attempts: number;
  locked_until: string | null;
  password_changed_at: string | null;
  created_at: string;
}

function serializeUser(u: UserRow) {
  const tier = getFeeTier(u.tier);
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    businessName: u.business_name,
    role: u.role,
    tier: u.tier,
    tierLabel: tier.label,
    feePercent: tier.percent_rate,
    feeFixedCents: tier.fixed_fee_cents,
    defaultCurrency: u.default_currency,
    invoicePrefix: u.invoice_prefix,
    defaultFeePayer: u.default_fee_payer,
    brandColor: u.brand_color,
    passwordChangedAt: u.password_changed_at,
    createdAt: u.created_at,
  };
}

const strongPassword = z
  .string()
  .min(8, 'Password must be at least 8 characters long')
  .max(128, 'Password is too long')
  .regex(/[A-Za-z]/, 'Password must contain at least one letter')
  .regex(/[0-9]/, 'Password must contain at least one number');

const registerSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    businessName: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(180),
    password: strongPassword,
  })
  .strict();

router.post('/register', async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid registration details' });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    logSecurityEvent({
      event: 'register_duplicate',
      severity: 'info',
      details: `Registration attempted for existing email ${email}`,
      ip: req.ip,
      userAgent: req.get('user-agent'),
    });
    res.status(409).json({ error: 'An account with this email already exists' });
    return;
  }

  const id = uid('usr');
  const passwordHash = await hashPassword(parsed.data.password);
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO users (id, email, password_hash, name, business_name, role, tier, default_currency, invoice_prefix, default_fee_payer, brand_color, token_version, failed_login_attempts, password_changed_at, created_at)
     VALUES (?, ?, ?, ?, ?, 'merchant', 'standard', 'USD', 'INV', 'client', '#0d9488', 1, 0, ?, ?)`
  ).run(id, email, passwordHash, parsed.data.name, parsed.data.businessName, now, now);

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as unknown as UserRow;
  const token = signToken({
    userId: user.id,
    email: user.email,
    role: user.role,
    tokenVersion: user.token_version,
  });
  setSessionCookie(res, token, user.role);

  logSecurityEvent({
    userId: user.id,
    event: 'register_success',
    severity: 'info',
    details: `Created new merchant account (${user.email})`,
    ip: req.ip,
    userAgent: req.get('user-agent'),
  });

  res.status(201).json({ token, user: serializeUser(user) });
});

const loginSchema = z
  .object({
    email: z.string().trim().email().max(180),
    password: z.string().min(1).max(128),
  })
  .strict();

router.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid email and password' });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as unknown as UserRow | undefined;

  if (!user) {
    // Constant-time rejection prevents email enumeration via response timing
    await dummyPasswordVerify(parsed.data.password);
    logSecurityEvent({
      event: 'login_failed',
      severity: 'warning',
      details: `Failed login for unknown email ${email}`,
      ip: req.ip,
      userAgent: req.get('user-agent'),
    });
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }

  // Enforce temporary account lockout after repeated failed attempts
  if (user.locked_until && new Date(user.locked_until).getTime() > Date.now()) {
    const minsLeft = Math.max(1, Math.ceil((new Date(user.locked_until).getTime() - Date.now()) / 60000));
    logSecurityEvent({
      userId: user.id,
      event: 'login_blocked_lockout',
      severity: 'warning',
      details: `Blocked login while account locked (${email})`,
      ip: req.ip,
      userAgent: req.get('user-agent'),
    });
    res.status(423).json({
      error: `Account temporarily locked due to repeated failed attempts. Try again in ${minsLeft} minute(s).`,
    });
    return;
  }

  const ok = await verifyPassword(parsed.data.password, user.password_hash);
  if (!ok) {
    const nextAttempts = (user.failed_login_attempts || 0) + 1;
    if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
      const lockedUntil = new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000).toISOString();
      db.prepare('UPDATE users SET failed_login_attempts = ?, locked_until = ? WHERE id = ?').run(
        nextAttempts,
        lockedUntil,
        user.id
      );
      logSecurityEvent({
        userId: user.id,
        event: 'account_locked',
        severity: 'critical',
        details: `Locked ${email} for ${LOCKOUT_MINUTES}m after ${nextAttempts} failed login attempts`,
        ip: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.status(423).json({
        error: `Account temporarily locked for ${LOCKOUT_MINUTES} minutes after too many failed attempts.`,
      });
      return;
    }

    db.prepare('UPDATE users SET failed_login_attempts = ? WHERE id = ?').run(nextAttempts, user.id);
    logSecurityEvent({
      userId: user.id,
      event: 'login_failed',
      severity: 'warning',
      details: `Failed login attempt ${nextAttempts}/${MAX_FAILED_ATTEMPTS} for ${email}`,
      ip: req.ip,
      userAgent: req.get('user-agent'),
    });
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }

  // Clear lockout counters on success
  if (user.failed_login_attempts > 0 || user.locked_until) {
    db.prepare('UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = ?').run(user.id);
  }

  const token = signToken({
    userId: user.id,
    email: user.email,
    role: user.role,
    tokenVersion: user.token_version,
  });
  setSessionCookie(res, token, user.role);

  logSecurityEvent({
    userId: user.id,
    event: 'login_success',
    severity: 'info',
    details: `Successful sign-in (${user.role}) for ${email}`,
    ip: req.ip,
    userAgent: req.get('user-agent'),
  });

  res.json({ token, user: serializeUser(user) });
});

router.post('/logout', (req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

router.post('/logout-all', requireAuth, (req: AuthedRequest, res) => {
  db.prepare('UPDATE users SET token_version = token_version + 1 WHERE id = ?').run(req.user!.userId);
  clearSessionCookie(res);
  logSecurityEvent({
    userId: req.user!.userId,
    event: 'sessions_revoked',
    severity: 'info',
    details: `Revoked all active sessions for ${req.user!.email}`,
    ip: req.ip,
    userAgent: req.get('user-agent'),
  });
  res.json({ ok: true });
});

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(128),
    newPassword: strongPassword,
  })
  .strict();

router.post('/change-password', requireAuth, async (req: AuthedRequest, res) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid password details' });
    return;
  }

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.userId) as unknown as UserRow | undefined;
  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  const ok = await verifyPassword(parsed.data.currentPassword, user.password_hash);
  if (!ok) {
    logSecurityEvent({
      userId: user.id,
      event: 'password_change_failed',
      severity: 'warning',
      details: `Incorrect current password during password change for ${user.email}`,
      ip: req.ip,
      userAgent: req.get('user-agent'),
    });
    res.status(401).json({ error: 'Current password is incorrect' });
    return;
  }

  if (parsed.data.currentPassword === parsed.data.newPassword) {
    res.status(400).json({ error: 'New password must be different from your current password' });
    return;
  }

  const newHash = await hashPassword(parsed.data.newPassword);
  const nextVersion = (user.token_version || 1) + 1;
  const now = new Date().toISOString();

  db.prepare('UPDATE users SET password_hash = ?, token_version = ?, password_changed_at = ? WHERE id = ?').run(
    newHash,
    nextVersion,
    now,
    user.id
  );

  const freshToken = signToken({
    userId: user.id,
    email: user.email,
    role: user.role,
    tokenVersion: nextVersion,
  });
  setSessionCookie(res, freshToken, user.role);

  logSecurityEvent({
    userId: user.id,
    event: 'password_changed',
    severity: 'info',
    details: `Password rotated and prior sessions revoked for ${user.email}`,
    ip: req.ip,
    userAgent: req.get('user-agent'),
  });

  res.json({ ok: true });
});

router.get('/me', requireAuth, (req: AuthedRequest, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.userId) as unknown as UserRow | undefined;
  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  res.json({ user: serializeUser(user) });
});

const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    businessName: z.string().trim().min(2).max(120).optional(),
    defaultCurrency: z.enum(['USD', 'EUR', 'GBP', 'CAD', 'AUD']).optional(),
    invoicePrefix: z.string().min(1).max(8).regex(/^[A-Za-z0-9-]+$/).optional(),
    defaultFeePayer: z.enum(['client', 'merchant']).optional(),
    brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  })
  .strict();

router.patch('/profile', requireAuth, (req: AuthedRequest, res) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid settings' });
    return;
  }

  const current = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.userId) as unknown as UserRow | undefined;
  if (!current) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  const d = parsed.data;
  db.prepare(
    `UPDATE users
     SET name = ?, business_name = ?, default_currency = ?, invoice_prefix = ?, default_fee_payer = ?, brand_color = ?
     WHERE id = ?`
  ).run(
    d.name ?? current.name,
    d.businessName ?? current.business_name,
    d.defaultCurrency ?? current.default_currency,
    (d.invoicePrefix ?? current.invoice_prefix).toUpperCase(),
    d.defaultFeePayer ?? current.default_fee_payer,
    d.brandColor ?? current.brand_color,
    current.id
  );

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(current.id) as unknown as UserRow;
  res.json({ user: serializeUser(updated) });
});

// Public endpoint: return fee tiers so Landing Page calculator uses live DB rates
router.get('/tiers', (_req, res) => {
  const tiers = db
    .prepare('SELECT id, label, percent_rate, fixed_fee_cents, min_monthly_volume_cents, description FROM fee_tiers ORDER BY min_monthly_volume_cents ASC')
    .all() as Array<{
    id: string;
    label: string;
    percent_rate: number;
    fixed_fee_cents: number;
    min_monthly_volume_cents: number;
    description: string;
  }>;

  res.json({
    tiers: tiers.map((t) => ({
      id: t.id,
      label: t.label,
      percentRate: t.percent_rate,
      fixedFeeCents: t.fixed_fee_cents,
      minMonthlyVolumeCents: t.min_monthly_volume_cents,
      description: t.description,
    })),
  });
});

export default router;
