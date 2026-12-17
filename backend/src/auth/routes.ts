import { createHash, randomBytes } from 'node:crypto';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import type pg from 'pg';
import { z } from 'zod';
import type { Env } from '../config/env.js';
import { HttpError } from '../http/errors.js';
import { escapeHtml, type Mailer } from '../mail/mailer.js';
import { privateUser, type UsersRepo } from '../users/repo.js';
import { profileFields } from '../users/schemas.js';
import { hashPassword, passwordSchema, verifyPassword } from './password.js';
import { requireAuth, type Sessions } from './session.js';

const RESET_TTL_MS = 60 * 60 * 1000;

const registerSchema = z.object({
  email: profileFields.email,
  username: profileFields.username,
  firstName: profileFields.firstName,
  lastName: profileFields.lastName,
  password: passwordSchema,
  language: profileFields.language.optional(),
});

const loginSchema = z.object({ username: z.string().min(1).max(30), password: z.string().min(1).max(128) });
const forgotSchema = z.object({ email: z.email().max(254) });
const resetSchema = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/), password: passwordSchema });

const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');

export interface AuthDeps {
  env: Env;
  db: pg.Pool;
  users: UsersRepo;
  sessions: Sessions;
  mailer: Mailer;
}

export function authRoutes({ env, db, users, sessions, mailer }: AuthDeps) {
  const r = Router();
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: env.NODE_ENV === 'test' ? 1000 : 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many attempts, try again later' },
  });

  r.post('/register', limiter, async (req, res) => {
    const body = registerSchema.parse(req.body);
    if (await users.byEmail(body.email)) throw new HttpError(409, 'This email is already registered');
    if (await users.byUsername(body.username)) throw new HttpError(409, 'This username is taken');
    const user = await users.create({ ...body, passwordHash: await hashPassword(body.password) });
    sessions.start(res, user);
    res.status(201).json(privateUser(user));
  });

  r.post('/login', limiter, async (req, res) => {
    const { username, password } = loginSchema.parse(req.body);
    const user = await users.byUsername(username);
    if (!user || !(await verifyPassword(user.password_hash, password))) {
      throw new HttpError(401, 'Wrong username or password');
    }
    sessions.start(res, user);
    res.json(privateUser(user));
  });

  r.post('/logout', (_req, res) => {
    sessions.end(res);
    res.status(204).end();
  });

  r.get('/me', requireAuth, async (req, res) => {
    const user = await users.byId(req.userId!);
    if (!user) throw new HttpError(401, 'Authentication required');
    res.json(privateUser(user));
  });

  // Always answers 204 so the endpoint can't be used to find out which emails have accounts.
  r.post('/forgot-password', limiter, async (req, res) => {
    const { email } = forgotSchema.parse(req.body);
    const user = await users.byEmail(email);
    if (user) {
      const token = randomBytes(32).toString('base64url');
      await db.query('INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES ($1, $2, $3)', [
        sha256(token),
        user.id,
        new Date(Date.now() + RESET_TTL_MS),
      ]);
      const link = `${env.PUBLIC_URL}/reset-password?token=${token}`;
      await mailer
        .send({
          to: user.email,
          subject: 'Reset your Sparrow password',
          text: `Hi ${user.first_name},\n\nOpen this link within an hour to choose a new password:\n${link}\n\nIf you didn't ask for this, ignore this mail.`,
          html: `<p>Hi ${escapeHtml(user.first_name)},</p><p><a href="${escapeHtml(link)}">Choose a new password</a> (valid for one hour).</p><p>If you didn't ask for this, ignore this mail.</p>`,
        })
        .catch((err: Error) => console.error('Reset mail failed:', err.message));
    }
    res.status(204).end();
  });

  r.post('/reset-password', limiter, async (req, res) => {
    const { token, password } = resetSchema.parse(req.body);
    const { rows } = await db.query<{ user_id: string }>(
      `UPDATE password_resets SET used_at = now()
       WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
       RETURNING user_id`,
      [sha256(token)],
    );
    const row = rows[0];
    if (!row) throw new HttpError(400, 'This reset link is invalid or has expired');
    const user = await users.update(row.user_id, { passwordHash: await hashPassword(password) });
    sessions.start(res, user);
    res.json(privateUser(user));
  });

  return r;
}
