import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { HttpError } from '../http/errors.js';

export const AVATAR_FILE = /^[0-9a-f-]{36}\.webp$/;

/**
 * Re-encodes any image to a 256px WebP and stores it. Re-encoding drops anything that
 * isn't pixels (scripts, metadata, polyglot files).
 */
export async function storeAvatar(avatarDir: string, input: Buffer): Promise<string> {
  let image: Buffer;
  try {
    image = await sharp(input, { limitInputPixels: 40_000_000 }).rotate().resize(256, 256, { fit: 'cover' }).webp({ quality: 85 }).toBuffer();
  } catch {
    throw new HttpError(400, 'This file is not a valid image');
  }
  await mkdir(avatarDir, { recursive: true });
  const file = `${randomUUID()}.webp`;
  await writeFile(path.join(avatarDir, file), image);
  return file;
}

export async function removeAvatar(avatarDir: string, file: string | null): Promise<void> {
  if (file && AVATAR_FILE.test(file)) await unlink(path.join(avatarDir, file)).catch(() => {});
}
