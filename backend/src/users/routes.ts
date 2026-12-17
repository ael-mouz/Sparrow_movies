import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import express, { Router } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import { z } from 'zod';
import { hashPassword, passwordSchema, verifyPassword } from '../auth/password.js';
import { requireAuth, type Sessions } from '../auth/session.js';
import { HttpError } from '../http/errors.js';
import { privateUser, publicUser, type UsersRepo } from './repo.js';
import { profileFields } from './schemas.js';

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const AVATAR_FILE = /^[0-9a-f-]{36}\.webp$/;

const updateSchema = z
  .object({
    email: profileFields.email,
    username: profileFields.username,
    firstName: profileFields.firstName,
    lastName: profileFields.lastName,
    language: profileFields.language,
    currentPassword: z.string().max(128),
    newPassword: passwordSchema,
  })
  .partial()
  .strict();

export interface UserDeps {
  users: UsersRepo;
  sessions: Sessions;
  storageDir: string;
}

export function userRoutes({ users, sessions, storageDir }: UserDeps) {
  const r = Router();
  const avatarDir = path.join(storageDir, 'avatars');
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_AVATAR_BYTES, files: 1, fields: 0 },
    fileFilter: (_req, file, cb) => cb(null, ALLOWED_TYPES.has(file.mimetype)),
  });

  r.get('/avatars/:file', (req, res, next) => {
    const file = String(req.params.file);
    if (!AVATAR_FILE.test(file)) return next(new HttpError(404, 'Not found'));
    res.sendFile(file, { root: avatarDir, maxAge: '7d', headers: { 'content-type': 'image/webp' } }, (err) => {
      if (err) next(new HttpError(404, 'Not found'));
    });
  });

  r.use('/users', requireAuth);

  r.get('/users/:id', async (req, res) => {
    const user = await users.byId(String(req.params.id));
    if (!user) throw new HttpError(404, 'User not found');
    res.json(user.id === req.userId ? privateUser(user) : publicUser(user));
  });

  r.patch('/users/me', async (req, res) => {
    const body = updateSchema.parse(req.body);
    const me = (await users.byId(req.userId!))!;

    if (body.email && body.email.toLowerCase() !== me.email.toLowerCase()) {
      const other = await users.byEmail(body.email);
      if (other && other.id !== me.id) throw new HttpError(409, 'This email is already registered');
    }
    if (body.username && body.username.toLowerCase() !== me.username.toLowerCase()) {
      const other = await users.byUsername(body.username);
      if (other && other.id !== me.id) throw new HttpError(409, 'This username is taken');
    }

    let passwordHash: string | undefined;
    if (body.newPassword) {
      if (me.password_hash && !(await verifyPassword(me.password_hash, body.currentPassword ?? ''))) {
        throw new HttpError(403, 'Current password is wrong');
      }
      passwordHash = await hashPassword(body.newPassword);
    }

    const updated = await users.update(me.id, {
      email: body.email,
      username: body.username,
      firstName: body.firstName,
      lastName: body.lastName,
      language: body.language,
      passwordHash,
    });
    // a password change invalidates every session, so issue a fresh cookie for this one
    if (passwordHash) sessions.start(res, updated);
    res.json(privateUser(updated));
  });

  r.put('/users/me/avatar', upload.single('avatar'), async (req, res) => {
    if (!req.file) throw new HttpError(400, 'Send a JPEG, PNG, WebP or GIF image of at most 2 MB in the "avatar" field');
    let image: Buffer;
    try {
      // Re-encoding drops anything that isn't pixels (scripts, metadata, polyglots).
      image = await sharp(req.file.buffer, { limitInputPixels: 40_000_000 })
        .rotate()
        .resize(256, 256, { fit: 'cover' })
        .webp({ quality: 85 })
        .toBuffer();
    } catch {
      throw new HttpError(400, 'This file is not a valid image');
    }
    await mkdir(avatarDir, { recursive: true });
    const file = `${randomUUID()}.webp`;
    await writeFile(path.join(avatarDir, file), image);
    const me = (await users.byId(req.userId!))!;
    const updated = await users.update(me.id, { avatarPath: file });
    if (me.avatar_path && AVATAR_FILE.test(me.avatar_path)) await unlink(path.join(avatarDir, me.avatar_path)).catch(() => {});
    res.json(privateUser(updated));
  });

  r.delete('/users/me/avatar', async (req, res) => {
    const me = (await users.byId(req.userId!))!;
    const updated = await users.update(me.id, { avatarPath: null });
    if (me.avatar_path && AVATAR_FILE.test(me.avatar_path)) await unlink(path.join(avatarDir, me.avatar_path)).catch(() => {});
    res.json(privateUser(updated));
  });

  return r;
}

export const multerErrors: express.ErrorRequestHandler = (err, _req, _res, next) => {
  if (err instanceof multer.MulterError) {
    next(new HttpError(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400, err.code === 'LIMIT_FILE_SIZE' ? 'Image is larger than 2 MB' : 'Invalid upload'));
    return;
  }
  next(err);
};
