import type { CookieOptions, RequestHandler, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { Env } from '../config/env.js';
import { HttpError } from '../http/errors.js';
import type { UsersRepo } from '../users/repo.js';

export const SESSION_COOKIE = 'sid';
const MAX_AGE_S = 60 * 60 * 24 * 7;
const SOCKET_AUDIENCE = 'socket';
const MEDIA_AUDIENCE = 'media';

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

  /** The user id of a valid session token, or undefined. */
  async verify(token: string): Promise<string | undefined> {
    try {
      const claims = jwt.verify(token, this.env.SESSION_SECRET, { algorithms: ['HS256'] }) as unknown as SessionClaims & { aud?: string };
      if (claims.aud) return undefined; // tokens minted for something else (e.g. sockets)
      const user = await this.users.byId(claims.sub);
      if (user && user.session_version === claims.v) return user.id;
    } catch {
      // invalid or expired: anonymous
    }
    return undefined;
  }

  /**
   * A one-minute token that lets the browser open the realtime connection when the API runs on
   * another origin than the web app (the session cookie is not sent cross-site).
   */
  async socketToken(userId: string): Promise<string> {
    const user = await this.users.byId(userId);
    return jwt.sign({ sub: userId, v: user?.session_version ?? -1 } satisfies SessionClaims, this.env.SESSION_SECRET, {
      algorithm: 'HS256',
      audience: SOCKET_AUDIENCE,
      expiresIn: 60,
    });
  }

  async verifySocketToken(token: string): Promise<string | undefined> {
    try {
      const claims = jwt.verify(token, this.env.SESSION_SECRET, { algorithms: ['HS256'], audience: SOCKET_AUDIENCE }) as unknown as SessionClaims;
      const user = await this.users.byId(claims.sub);
      if (user && user.session_version === claims.v) return user.id;
    } catch {
      // invalid or expired
    }
    return undefined;
  }

  /**
   * Signed media URLs: the web app may load video and subtitles straight from the API's own
   * origin (no cookie there), so those URLs carry a token bound to one user and one movie.
   */
  mediaToken(userId: string, movieId: string): string {
    return jwt.sign({ sub: userId, mid: movieId }, this.env.SESSION_SECRET, { algorithm: 'HS256', audience: MEDIA_AUDIENCE, expiresIn: '8h' });
  }

  verifyMediaToken(token: string, movieId: string): string | undefined {
    try {
      const claims = jwt.verify(token, this.env.SESSION_SECRET, { algorithms: ['HS256'], audience: MEDIA_AUDIENCE }) as { sub: string; mid: string };
      return claims.mid === movieId ? claims.sub : undefined;
    } catch {
      return undefined;
    }
  }

  /** Reads the cookie and sets req.userId when the session is valid. Never fails the request. */
  load: RequestHandler = async (req, _res, next) => {
    const token: unknown = req.cookies?.[SESSION_COOKIE];
    if (typeof token === 'string') req.userId = await this.verify(token);
    next();
  };
}

export const requireAuth: RequestHandler = (req, _res, next) => {
  next(req.userId ? undefined : new HttpError(401, 'Authentication required'));
};
