import path from 'node:path';
import { z } from 'zod';

const optional = z
  .string()
  .optional()
  .transform((v) => (v ? v : undefined));

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  /** Where the browser app lives (used for redirects and links in mails). */
  PUBLIC_URL: z.url().default('http://localhost:5173'),
  /**
   * Origin the 42 and GitHub apps send people back to, when it is not PUBLIC_URL
   * (an older address that now redirects to PUBLIC_URL, so the apps need no change).
   */
  OAUTH_CALLBACK_URL: z.url().optional(),
  DATABASE_URL: z.string().default('postgres://gloam:gloam@localhost:5432/gloam'),
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET must be at least 32 characters'),
  STORAGE_DIR: z.string().default(path.resolve('storage')),
  /** disk budget for downloaded films, in GB */
  STORAGE_MAX_GB: z.coerce.number().positive().max(10_000).default(3),

  FORTYTWO_CLIENT_ID: optional,
  FORTYTWO_CLIENT_SECRET: optional,
  GITHUB_CLIENT_ID: optional,
  GITHUB_CLIENT_SECRET: optional,

  /** dev only: extra hosts .torrent files may come from (comma separated); ignored in production */
  DEV_TORRENT_HOSTS: optional,
  TMDB_API_KEY: optional,
  OPENSUBTITLES_API_KEY: optional,
  OMDB_API_KEY: optional,
  /** 'archive': archive.org films play from archive.org itself; 'off': everything streams through this server. */
  DIRECT_PLAYBACK: z.enum(['archive', 'off']).default('archive'),

  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  SMTP_USER: optional,
  SMTP_PASS: optional,
  /** when set, mail goes through Resend's HTTPS API instead of SMTP */
  RESEND_API_KEY: optional,
  MAIL_FROM: z.string().default('Gloam <no-reply@gloam.local>'),
});

export type Env = z.infer<typeof schema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment:\n${issues}`);
  }
  return parsed.data;
}
