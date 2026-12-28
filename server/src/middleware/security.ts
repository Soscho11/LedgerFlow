import helmet from 'helmet';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import type { Request, Response, NextFunction } from 'express';
import { config } from '../config.js';

export function buildHelmetMiddleware() {
  return helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: ["'self'"],
        frameAncestors: ["'none'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        upgradeInsecureRequests: config.cookieSecure ? [] : null,
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'same-origin' },
    frameguard: { action: 'deny' },
    hsts: config.cookieSecure
      ? { maxAge: 31536000, includeSubDomains: true, preload: true }
      : false,
    noSniff: true,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  });
}

export function buildCorsMiddleware() {
  const allowlist = new Set(config.corsOrigins);
  return cors({
    origin(origin, callback) {
      // Allow same-origin / server-to-server / curl requests without Origin header
      if (!origin || allowlist.has(origin.replace(/\/+$/, ''))) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    maxAge: 600,
  });
}

/**
 * Extra security headers & strict no-store caching for API responses so sensitive
 * financial or auth data is never cached in shared proxies or browser history.
 */
export function apiSecurityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(self)');
  next();
}

export function noIndexHeader(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  next();
}

/**
 * Reject HTTP Parameter Pollution (unexpected array values in query string).
 */
export function preventParamPollution(req: Request, res: Response, next: NextFunction): void {
  for (const [key, val] of Object.entries(req.query)) {
    if (Array.isArray(val)) {
      res.status(400).json({ error: `Duplicate query parameter "${key}" is not allowed` });
      return;
    }
  }
  next();
}

/**
 * CSRF defense-in-depth for cookie-authenticated state-changing requests.
 * Rejects cross-site browser requests whose Origin/Referer is outside our explicit allowlist.
 */
export function csrfOriginCheck(req: Request, res: Response, next: NextFunction): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }

  // Only enforce Origin allowlist when a cookie session is present without Bearer token
  const hasCookie = Boolean(req.cookies && req.cookies[config.cookieName]);
  const hasBearer = Boolean(req.headers.authorization?.startsWith('Bearer '));
  if (!hasCookie || hasBearer) {
    next();
    return;
  }

  const origin = req.headers.origin;
  const referer = req.headers.referer;
  const allowlist = new Set(config.corsOrigins);

  const checkUrl = (raw: string): boolean => {
    try {
      const u = new URL(raw);
      return allowlist.has(`${u.protocol}//${u.host}`);
    } catch {
      return false;
    }
  };

  if (origin && !checkUrl(origin)) {
    res.status(403).json({ error: 'Cross-site request rejected (invalid Origin)' });
    return;
  }
  if (!origin && referer && !checkUrl(referer)) {
    res.status(403).json({ error: 'Cross-site request rejected (invalid Referer)' });
    return;
  }
  next();
}

export const globalApiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many requests from this IP. Please slow down and try again.' },
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many failed authentication attempts. Please wait 15 minutes and try again.' },
});

export const portalMutationLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 15,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many checkout or signature attempts. Please wait a few minutes.' },
});

export const portalReadLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 90,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many portal requests. Please try again shortly.' },
});
