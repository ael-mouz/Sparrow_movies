import { SOURCE_TIMEOUT_MS, splitTitleYear, type MovieSource, type SourceMovie } from './types.js';

/**
 * LegitTorrents (http://www.legittorrents.info): a tracker that only lists freely
 * distributable content. It has no JSON API, so we read its torrent list page.
 *
 * NOT YET VERIFIED against the live site (it was unreachable from the dev sandbox);
 * the parser is deliberately tolerant and is covered by tests on a sample page.
 */
const BASE = 'http://www.legittorrents.info';
/** Category id of "Movies" on the site. */
export const MOVIES_CATEGORY = '1';

const decodeEntities = (s: string) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ');

/** Extracts one movie per torrent row: a details link (40-hex id) plus a download link. */
export function parseList(html: string): SourceMovie[] {
  const movies = new Map<string, SourceMovie>();
  const rows = html.split(/<tr[\s>]/i);
  for (const row of rows) {
    const details = /page=torrent-details&(?:amp;)?id=([0-9a-f]{40})"[^>]*>([^<]{1,300})</i.exec(row);
    if (!details) continue;
    const id = details[1]!.toLowerCase();
    if (movies.has(id)) continue;
    const download = /href="((?:\.\/)?download\.php\?id=[0-9a-f]{40}[^"]*)"/i.exec(row);
    const rawTitle = decodeEntities(details[2]!).trim();
    const { title, year } = splitTitleYear(rawTitle);
    const numbers = [...row.matchAll(/<td[^>]*>\s*(?:<[^>]+>\s*)*(\d{1,7})\s*(?:<\/[^>]+>\s*)*<\/td>/gi)].map((m) => Number(m[1]));
    movies.set(id, {
      source: 'legittorrents',
      sourceId: id,
      title,
      year,
      summary: null,
      coverUrl: null,
      genres: [],
      torrentUrl: download
        ? new URL(decodeEntities(download[1]!).replace(/^\.\//, ''), `${BASE}/`).toString()
        : `${BASE}/download.php?id=${id}`,
      // the seeders column is usually the first count in the row
      popularity: numbers[0] ?? 0,
    });
  }
  return [...movies.values()];
}

export class LegitTorrentsSource implements MovieSource {
  readonly name = 'legittorrents';

  private async list(params: Record<string, string>): Promise<SourceMovie[]> {
    const qs = new URLSearchParams({ page: 'torrents', category: MOVIES_CATEGORY, active: '1', ...params });
    const res = await fetch(`${BASE}/index.php?${qs}`, { signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`legittorrents answered ${res.status}`);
    return parseList(await res.text());
  }

  popular(page: number) {
    return this.list({ order: '5', by: '2', pages: String(page) });
  }

  search(term: string, page: number) {
    return this.list({ search: term.trim().slice(0, 100), pages: String(page) });
  }
}
