import argon2 from 'argon2';
import { z } from 'zod';

const COMMON = new Set([
  'password', 'password1', 'password123', '12345678', '123456789', '1234567890', 'qwertyuiop',
  'azertyuiop', 'iloveyou', 'sunshine1', 'football1', 'welcome1', 'admin123', 'letmein1', 'hypertube1', 'gloam1234',
]);

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters')
  .refine((p) => /[a-z]/i.test(p) && /\d/.test(p), 'Password must contain letters and numbers')
  .refine((p) => !COMMON.has(p.toLowerCase()), 'This password is too common');

export function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id });
}

export async function verifyPassword(hash: string | null, password: string): Promise<boolean> {
  if (!hash) return false;
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}
