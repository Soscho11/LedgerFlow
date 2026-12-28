import crypto from 'node:crypto';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, '..');

const isProd = process.env.NODE_ENV === 'production';

function resolveJwtSecret(): string {
  const raw = (process.env.JWT_SECRET || '').trim();
  if (raw.length >= 32) return raw;
  if (isProd) {
    throw new Error(
      'SECURITY ERROR: JWT_SECRET must be set to a random string of at least 32 characters in production.'
    );
  }
  if (raw.length > 0) {
    console.warn('[security] JWT_SECRET is shorter than 32 chars. Generating ephemeral dev secret instead.');
  } else {
    console.warn('[security] No JWT_SECRET set — using ephemeral CSPRNG secret for this dev session. Set JWT_SECRET in .env to persist sessions across restarts.');
  }
  return crypto.randomBytes(48).toString('hex');
}

const defaultOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4000',
  'http://127.0.0.1:4000',
];

const appUrl = (process.env.APP_URL || 'http://localhost:5173').replace(/\/+$/, '');
const parsedOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((s) => s.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const corsOrigins = Array.from(
  new Set(parsedOrigins.length > 0 ? [...parsedOrigins, appUrl] : [...defaultOrigins, appUrl])
);

export const config = {
  port: Number(process.env.PORT || 4000),
  dbPath: process.env.DB_PATH
    ? path.resolve(serverRoot, process.env.DB_PATH)
    : path.resolve(serverRoot, 'data', 'ledgerflow.sqlite'),
  jwtSecret: resolveJwtSecret(),
  jwtIssuer: 'ledgerflow-api',
  jwtAudience: 'ledgerflow-app',
  appUrl,
  corsOrigins,
  cookieName: 'lf_session',
  cookieSecure: process.env.COOKIE_SECURE === 'true' || isProd,
  cookieSameSite: (
    process.env.COOKIE_SAMESITE === 'none' || process.env.COOKIE_SAMESITE === 'strict'
      ? process.env.COOKIE_SAMESITE
      : 'lax'
  ) as 'lax' | 'strict' | 'none',
  trustProxy: Number(process.env.TRUST_PROXY || 0),
  stripeSecretKey: process.env.STRIPE_SECRET_KEY || '',
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
  isProd,
  clientDistPath: path.resolve(serverRoot, '..', 'client', 'dist'),
};
