import type { RequestHandler } from 'express';
import { HttpError } from './errors.js';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF guard for cookie-authenticated routes: state-changing requests must come from our own
 * origin. Browsers always send Origin on cross-site POST/PATCH/DELETE, so a missing or foreign
 * Origin on such a request is refused. Requests with a Bearer token (public API) are exempt:
 * they carry no ambient credentials.
 */
export function sameOrigin(allowedOrigin: string): RequestHandler {
  const allowed = new URL(allowedOrigin).origin;
  return (req, _res, next) => {
    if (SAFE.has(req.method) || req.headers.authorization?.startsWith('Bearer ')) return next();
    const origin = req.headers.origin;
    if (origin && origin !== allowed) return next(new HttpError(403, 'Cross-site request refused'));
    if (!origin && req.cookies?.sid) {
      const referer = req.headers.referer;
      if (!referer || new URL(referer).origin !== allowed) return next(new HttpError(403, 'Cross-site request refused'));
    }
    next();
  };
}
