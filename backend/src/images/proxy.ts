import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import sharp from 'sharp';

const ALLOWED_HOSTS = ['archive.org', 'image.tmdb.org', 'publicdomaintorrents.info'];
const MAX_BYTES = 8 * 1024 * 1024;
const PLACEHOLDER = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 3"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2c221a"/><stop offset="1" stop-color="#15100c"/></linearGradient></defs><rect width="2" height="3" fill="url(#g)"/></svg>`,
);

const allowed = (u: URL) => u.protocol === 'https:' && ALLOWED_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`));

/** Our URL for an external cover/photo, or null. */
/** widths the proxy resizes to: posters and photos, or wide backdrops */
const WIDTHS = [185, 342, 500, 1280] as const;

export function imageUrl(external: string | null, width: (typeof WIDTHS)[number] = 500): string | null {
  if (!external) return null;
  try {
    if (!allowed(new URL(external))) return null;
    return `/api/img?u=${encodeURIComponent(external)}${width === 500 ? '' : `&w=${width}`}`;
  } catch {
    return null;
  }
}

/**
 * Covers and cast photos go through our server: cached on disk, re-encoded to WebP, and when
 * the remote image is missing we answer with a placeholder instead of an error, so the browser
 * console stays clean.
 */
export function imageRoutes(storageDir: string, fetcher: typeof fetch = fetch) {
  const r = Router();
  const dir = path.join(storageDir, 'images');

  r.get('/img', async (req, res) => {
    const raw = typeof req.query.u === 'string' ? req.query.u : '';
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      return void res.type('image/svg+xml').send(PLACEHOLDER);
    }
    if (!allowed(url)) return void res.type('image/svg+xml').send(PLACEHOLDER);
    const width = WIDTHS.find((w) => String(w) === req.query.w) ?? 500;
    const key = width === 500 ? url.href : `${url.href}#${width}`;
    const file = path.join(dir, `${createHash('sha1').update(key).digest('hex')}.webp`);
    // browsers and the CDN in front keep a picture for a year: its URL never changes meaning
    res.set('Cache-Control', 'public, max-age=31536000, s-maxage=31536000, immutable');
    res.set('CDN-Cache-Control', 'public, max-age=31536000, immutable');
    try {
      return void res.type('image/webp').send(await readFile(file));
    } catch {
      // not cached yet
    }
    try {
      let current = url;
      let response: Response | undefined;
      for (let hop = 0; hop < 4; hop++) {
        response = await fetcher(current, { redirect: 'manual', signal: AbortSignal.timeout(8000) });
        const loc = response.headers.get('location');
        if (response.status >= 300 && response.status < 400 && loc) {
          current = new URL(loc, current);
          if (!allowed(current)) throw new Error('redirect to a host that is not allowed');
          continue;
        }
        break;
      }
      if (!response?.ok) throw new Error('missing');
      const body = Buffer.from(await response.arrayBuffer());
      if (body.length > MAX_BYTES) throw new Error('too large');
      const webp = await sharp(body, { limitInputPixels: 40_000_000 }).resize({ width, withoutEnlargement: true }).webp({ quality: width > 500 ? 70 : 78, effort: 3 }).toBuffer();
      await mkdir(dir, { recursive: true });
      await writeFile(file, webp);
      res.type('image/webp').send(webp);
    } catch {
      res.set('Cache-Control', 'public, max-age=3600').type('image/svg+xml').send(PLACEHOLDER);
    }
  });

  return r;
}
