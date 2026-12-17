import type { CookieOptions, RequestHandler, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { Env } from '../config/env.js';
import { HttpError } from '../http/errors.js';
import type { UsersRepo } from '../users/repo.js';

export const SESSION_COOKIE = 'sid';
const MAX_AGE_S = 60 * 60 * 24 * 7;

interface SessionClaims {
  sub: string;
  v: number;
}

export class Sessions {
  constructor(
    private readonly env: Env,
    private readonly users: UsersRepo,
  ) {}

  private cookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.env.NODE_ENV === 'production',
      path: '/',
    };
  }

  start(res: Response, user: { id: string; session_version: number }) {
    const token = jwt.sign({ sub: user.id, v: user.session_version } satisfies SessionClaims, this.env.SESSION_SECRET, {
      algorithm: 'HS256',
      expiresIn: MAX_AGE_S,
    });
    res.cookie(SESSION_COOKIE, token, { ...this.cookieOptions(), maxAge: MAX_AGE_S * 1000 });
  }

  end(res: Response) {
    res.clearCookie(SESSION_COOKIE, this.cookieOptions());
  }

  /** Reads the cookie and sets req.userId when the session is valid. Never fails the request. */
  load: RequestHandler = async (req, _res, next) => {
    const token: unknown = req.cookies?.[SESSION_COOKIE];
    if (typeof token !== 'string') return next();
    try {
      const claims = jwt.verify(token, this.env.SESSION_SECRET, { algorithms: ['HS256'] }) as unknown as SessionClaims;
      const user = await this.users.byId(claims.sub);
      if (user && user.session_version === claims.v) req.userId = user.id;
    } catch {
      // invalid or expired cookie: treat as anonymous
    }
    next();
  };
}

export const requireAuth: RequestHandler = (req, _res, next) => {
  next(req.userId ? undefined : new HttpError(401, 'Authentication required'));
};
