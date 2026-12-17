import { randomBytes, timingSafeEqual } from 'node:crypto';
import { Router, type Request } from 'express';
import passport from 'passport';
import FortyTwoStrategy from 'passport-42';
import { Strategy as GitHubStrategy, type StrategyOptions as GitHubOptions } from 'passport-github2';
import type { StateStore } from 'passport-oauth2';
import type { Profile } from 'passport';
import type { Env } from '../config/env.js';
import { HttpError } from '../http/errors.js';
import type { UserRow, UsersRepo } from '../users/repo.js';
import type { Sessions } from './session.js';

const STATE_COOKIE = 'oauth_state';

/**
 * passport-oauth2 state store kept in a short-lived httpOnly cookie, so we don't need
 * server-side sessions. Protects the callback against login CSRF.
 */
function cookieStateStore(secure: boolean) {
  return {
    store(req: Request, cb: (err: Error | null, state?: string) => void) {
      const state = randomBytes(24).toString('base64url');
      req.res!.cookie(STATE_COOKIE, state, { httpOnly: true, sameSite: 'lax', secure, maxAge: 10 * 60 * 1000, path: '/api/auth/oauth' });
      cb(null, state);
    },
    verify(req: Request, state: string, cb: (err: Error | null, ok: boolean, info?: { message: string }) => void) {
      const expected: unknown = req.cookies?.[STATE_COOKIE];
      req.res!.clearCookie(STATE_COOKIE, { path: '/api/auth/oauth' });
      const ok =
        typeof expected === 'string' &&
        typeof state === 'string' &&
        expected.length === state.length &&
        timingSafeEqual(Buffer.from(expected), Buffer.from(state));
      cb(null, ok, ok ? undefined : { message: 'Invalid state' });
    },
  };
}

class OAuthError extends Error {}

export interface OAuthDeps {
  env: Env;
  users: UsersRepo;
  sessions: Sessions;
}

export function configuredProviders(env: Env): string[] {
  const list: string[] = [];
  if (env.FORTYTWO_CLIENT_ID && env.FORTYTWO_CLIENT_SECRET) list.push('42');
  if (env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET) list.push('github');
  return list;
}

export function oauthRoutes({ env, users, sessions }: OAuthDeps) {
  const r = Router();
  const authenticator = new passport.Passport();
  const secure = env.NODE_ENV === 'production';
  const callbackBase = `${env.PUBLIC_URL}/api/auth/oauth`;

  async function findOrCreate(provider: string, profile: Profile): Promise<UserRow> {
    const existing = await users.findByIdentity(provider, profile.id);
    if (existing) return existing;
    const email = profile.emails?.find((e) => e.value)?.value;
    if (!email) throw new OAuthError('no_email');
    if (await users.byEmail(email)) throw new OAuthError('email_taken');
    const [first, ...rest] = (profile.displayName || profile.username || 'Movie Fan').trim().split(/\s+/);
    const user = await users.create({
      email,
      username: await users.freeUsername(profile.username ?? email.split('@')[0] ?? 'user'),
      firstName: (profile.name?.givenName || first || 'Movie').slice(0, 50),
      lastName: (profile.name?.familyName || rest.join(' ') || 'Fan').slice(0, 50),
      passwordHash: null,
    });
    await users.linkIdentity(user.id, provider, profile.id);
    return user;
  }

  const verify =
    (provider: string) =>
    (_access: string, _refresh: string, profile: Profile, done: (err: unknown, user?: UserRow | false, info?: unknown) => void) => {
      findOrCreate(provider, profile).then(
        (u) => done(null, u),
        (err: unknown) => (err instanceof OAuthError ? done(null, false, { message: err.message }) : done(err)),
      );
    };

  // passport-oauth2 picks the call shape by arity, so the 2/3-argument functions are what it needs
  const store = cookieStateStore(secure) as unknown as StateStore;
  if (env.FORTYTWO_CLIENT_ID && env.FORTYTWO_CLIENT_SECRET) {
    authenticator.use(
      '42',
      new FortyTwoStrategy(
        {
          clientID: env.FORTYTWO_CLIENT_ID,
          clientSecret: env.FORTYTWO_CLIENT_SECRET,
          callbackURL: `${callbackBase}/42/callback`,
          store,
        },
        verify('42'),
      ),
    );
  }
  if (env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET) {
    authenticator.use(
      'github',
      new GitHubStrategy(
        {
          clientID: env.GITHUB_CLIENT_ID,
          clientSecret: env.GITHUB_CLIENT_SECRET,
          callbackURL: `${callbackBase}/github/callback`,
          scope: ['read:user', 'user:email'],
          store,
        } as GitHubOptions,
        verify('github'),
      ),
    );
  }

  const enabled = new Set(configuredProviders(env));

  r.get('/providers', (_req, res) => {
    res.json({ providers: [...enabled] });
  });

  r.get('/oauth/:provider', (req, res, next) => {
    const provider = String(req.params.provider);
    if (!enabled.has(provider)) return next(new HttpError(404, 'Unknown provider'));
    authenticator.authenticate(provider, { session: false })(req, res, next);
  });

  r.get('/oauth/:provider/callback', (req, res, next) => {
    const provider = String(req.params.provider);
    if (!enabled.has(provider)) return next(new HttpError(404, 'Unknown provider'));
    authenticator.authenticate(
      provider,
      { session: false },
      (err: unknown, user: UserRow | false, info?: { message?: string }) => {
        if (err) {
          console.error(`OAuth ${provider} failed:`, err instanceof Error ? err.message : err);
          return res.redirect(`${env.PUBLIC_URL}/login?error=oauth_failed`);
        }
        if (!user) {
          const reason = info?.message && /^[a-z_]+$/.test(info.message) ? info.message : 'oauth_denied';
          return res.redirect(`${env.PUBLIC_URL}/login?error=${reason}`);
        }
        sessions.start(res, user);
        res.redirect(`${env.PUBLIC_URL}/library`);
      },
    )(req, res, next);
  });

  return r;
}
