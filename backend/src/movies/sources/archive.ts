import { z } from 'zod';
import { SOURCE_TIMEOUT_MS, type MovieSource, type SourceMovie } from './types.js';

/**
 * Internet Archive "Feature Films" collection: public-domain and openly licensed films.
 * Search: https://archive.org/advancedsearch.php (documented at https://archive.org/advancedsearch.php)
 * Every item has a torrent at /download/<id>/<id>_archive.torrent with HTTP web seeds.
 */
const BASE = 'https://archive.org';
const ROWS = 50;

const textish = z.union([z.string(), z.array(z.string())]).optional();
const docSchema = z.object({
  identifier: z.string().regex(/^[A-Za-z0-9._-]+$/),
  title: textish,
  year: z.union([z.string(), z.number()]).optional(),
  description: textish,
  subject: textish,
  downloads: z.number().optional(),
});
const responseSchema = z.object({ response: z.object({ docs: z.array(z.unknown()) }) });

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const stripHtml = (s: string) => s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

export function toSourceMovie(raw: unknown): SourceMovie | null {
  const parsed = docSchema.safeParse(raw);
  if (!parsed.success) return null;
  const d = parsed.data;
  const title = first(d.title)?.trim();
  if (!title) return null;
  const year = Number(d.year);
  const subjects = (Array.isArray(d.subject) ? d.subject : (d.subject?.split(';') ?? [])).map((s) => s.trim()).filter(Boolean);
  const description = first(d.description);
  return {
    source: 'archive',
    sourceId: d.identifier,
    title,
    year: Number.isInteger(year) && year > 1850 && year < 2100 ? year : null,
    summary: description ? stripHtml(description).slice(0, 2000) : null,
    coverUrl: `${BASE}/services/img/${encodeURIComponent(d.identifier)}`,
    genres: subjects.slice(0, 5),
    torrentUrl: `${BASE}/download/${encodeURIComponent(d.identifier)}/${encodeURIComponent(d.identifier)}_archive.torrent`,
    popularity: d.downloads ?? 0,
  };
}

/** Escapes a user term for the Lucene query syntax archive.org uses. */
export function luceneEscape(term: string): string {
  return term.replace(/[+\-&|!(){}[\]^"~*?:\\/]/g, '\\$&');
}

export class ArchiveSource implements MovieSource {
  readonly name = 'archive';

  private async query(q: string, page: number, sort: string): Promise<SourceMovie[]> {
    const params = new URLSearchParams({ q, rows: String(ROWS), page: String(page), output: 'json' });
    for (const f of ['identifier', 'title', 'year', 'description', 'subject', 'downloads']) params.append('fl[]', f);
    params.append('sort[]', sort);
    const res = await fetch(`${BASE}/advancedsearch.php?${params}`, { signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`archive.org answered ${res.status}`);
    const body = responseSchema.parse(await res.json());
    return body.response.docs.map(toSourceMovie).filter((m): m is SourceMovie => m !== null);
  }

  popular(page: number) {
    return this.query('collection:(feature_films) AND mediatype:(movies)', page, 'downloads desc');
  }

  search(term: string, page: number) {
    const words = term.trim().split(/\s+/).filter(Boolean).map(luceneEscape);
    if (words.length === 0) return this.popular(page);
    return this.query(`collection:(feature_films) AND mediatype:(movies) AND title:(${words.join(' AND ')})`, page, 'downloads desc');
  }
}
