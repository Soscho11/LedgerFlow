import express from 'express';
import cookieParser from 'cookie-parser';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { db, initDatabase } from './db.js';
import { isLiveStripeConfigured } from './stripe.js';
import {
  buildHelmetMiddleware,
  buildCorsMiddleware,
  apiSecurityHeaders,
  noIndexHeader,
  preventParamPollution,
  csrfOriginCheck,
  globalApiLimiter,
  authLimiter,
  portalReadLimiter,
  portalMutationLimiter,
} from './middleware/security.js';
import authRoutes from './routes/auth.js';
import dashboardRoutes from './routes/dashboard.js';
import clientsRoutes from './routes/clients.js';
import proposalsRoutes from './routes/proposals.js';
import invoicesRoutes from './routes/invoices.js';
import portalRoutes from './routes/portal.js';
import paymentsRoutes from './routes/payments.js';
import adminRoutes from './routes/admin.js';

initDatabase();

const app = express();

// Never advertise framework version
app.disable('x-powered-by');
if (config.trustProxy > 0) {
  app.set('trust proxy', config.trustProxy);
}

// Core security middleware
app.use(buildHelmetMiddleware());
app.use(buildCorsMiddleware());
app.use(cookieParser());
app.use(express.json({ limit: '100kb', strict: true }));
app.use(preventParamPollution);
app.use('/api', apiSecurityHeaders);
app.use('/api', csrfOriginCheck);
app.use('/api', globalApiLimiter);

// Strict auth brute-force rate limiters
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
app.use('/api/auth/change-password', authLimiter);

// Public portal rate limiting & search-engine noindex protection
app.use('/api/portal', noIndexHeader, portalReadLimiter);
app.post('/api/portal/:token/pay', portalMutationLimiter);
app.post('/api/portal/:token/accept', portalMutationLimiter);

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'ledgerflow-api',
    stripeMode: isLiveStripeConfigured() ? 'live' : 'simulated',
    security: {
      helmet: true,
      httpOnlyCookies: true,
      csrfOriginGuard: true,
      rateLimiting: true,
      auditLogging: true,
    },
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/clients', clientsRoutes);
app.use('/api/proposals', proposalsRoutes);
app.use('/api/invoices', invoicesRoutes);
app.use('/api/portal', portalRoutes);
app.use('/api/payments', paymentsRoutes);
app.use('/api/admin', adminRoutes);

// Serve built React frontend in production
if (fs.existsSync(config.clientDistPath)) {
  app.use(express.static(config.clientDistPath, { dotfiles: 'ignore', index: false }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) {
      next();
      return;
    }
    if (req.path.startsWith('/portal/')) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    }
    res.sendFile(path.join(config.clientDistPath, 'index.html'));
  });
}

// Generic API 404 & safe error handler (never leaks stack traces or raw internals)
app.use('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

app.use((err: Error & { type?: string; status?: number }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Malformed JSON request body' });
    return;
  }
  if (err.type === 'entity.too.large') {
    res.status(413).json({ error: 'Request payload too large' });
    return;
  }
  console.error('[server error]', err);
  res.status(500).json({ error: 'Internal server error' });
});

const server = app.listen(config.port, () => {
  console.log(
    `LedgerFlow API running on http://localhost:${config.port} (Stripe: ${isLiveStripeConfigured() ? 'live' : 'simulated'}, SecureCookie: ${config.cookieSecure})`
  );
});

// Graceful shutdown cleanly closes HTTP listener and SQLite WAL
const shutdown = () => {
  server.close(() => {
    try {
      db.close();
    } catch {
      // ignore if already closed
    }
    process.exit(0);
  });
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
