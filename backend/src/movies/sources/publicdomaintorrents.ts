import { SOURCE_TIMEOUT_MS, splitTitleYear, type MovieSource, type SourceMovie } from './types.js';

/**
 * Public Domain Torrents (publicdomaintorrents.info): old films whose copyright has
 * lapsed, each with its own .torrent. There is no API, so we read two kinds of page:
 * the full title list (nshowcat.html?category=ALL) and one page per film.
 */
const BASE = 'https://www.publicdomaintorrents.info';
const PAGE_SIZE = 24;
const LIST_TTL_MS = 6 * 60 * 60 * 1000;

export interface ListEntry {
  id: string;
  title: string;
}

const decodeEntities = (s: string) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ');

/** Every film link on a category page, in page order, once each. */
export function parseCategory(html: string): ListEntry[] {
  const seen = new Map<string, ListEntry>();
  for (const m of html.matchAll(/href=["']?[^"'\s>]*nshowmovie\.html\?movieid=(\d+)["']?[^>]*>\s*(?:<(?:font|b|strong|span)[^>]*>\s*)*([^<]{1,200})</gi)) {
    const id = m[1]!;
    const title = decodeEntities(m[2]!).trim();
    if (title && !seen.has(id)) seen.set(id, { id, title });
  }
  return [...seen.values()];
}

/** Picks the torrent a browser plays best: an MP4 first (the PSP cut is the sharpest), then anything else. */
function pickTorrent(urls: string[]): string | null {
  const rank = (u: string) => (/_PSP\.MP4\.torrent/i.test(u) ? 0 : /\.mp4\.torrent/i.test(u) ? 1 : 2);
  return [...urls].sort((a, b) => rank(a) - rank(b))[0] ?? null;
}

/** Reads one film page. Returns null when the page has no torrent. */
export function parseMovie(html: string, entry: ListEntry): SourceMovie | null {
  const torrents = [...html.matchAll(/href=["']?([^"'\s>]*btdownload\.php\?type=torrent&(?:amp;)?file=[^"'\s>]+?\.torrent)["'\s>]/gi)].map((m) =>
    decodeEntities(m[1]!),
  );
  const torrentUrl = pickTorrent(torrents);
  if (!torrentUrl) return null;
  // the film's still; the site's own banners (hdsale.png) live in the same folder
  const cover = [...html.matchAll(/<img[^>]+src=["']?([^"'\s>]*grabs\/[^"'\s>]+)/gi)].map((m) => m[1]!).find((src) => !/hdsale|sale\.|banner/i.test(src));
  const { title, year } = splitTitleYear(entry.title);
  return {
    source: 'publicdomaintorrents',
    sourceId: entry.id,
    title,
    year,
    // the synopsis, genres and year come from TMDb once the film is matched
    summary: null,
    coverUrl: cover ? new URL(cover, `${BASE}/`).toString().replace(/^http:/i, 'https:') : null,
    genres: [],
    torrentUrl,
    popularity: (html.match(/yellow-star/gi) ?? []).length,
    licenseUrl: 'https://creativecommons.org/publicdomain/mark/1.0/',
  };
}

async function get(url: string): Promise<string> {
  const res = await fetch(url, { signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`publicdomaintorrents answered ${res.status}`);
  return res.text();
}

export class PublicDomainTorrentsSource implements MovieSource {
  readonly name = 'publicdomaintorrents';
  private list: { at: number; entries: ListEntry[] } | null = null;
  private movies = new Map<string, SourceMovie | null>();

  private async entries(): Promise<ListEntry[]> {
    if (this.list && Date.now() - this.list.at < LIST_TTL_MS) return this.list.entries;
    const html = await get(`${BASE}/nshowcat.html?category=ALL`);
    const entries = parseCategory(html);
    if (entries.length === 0) throw new Error(`no film links on the list page (${html.length} bytes)`);
    this.list = { at: Date.now(), entries };
    return entries;
  }

  private async details(entries: ListEntry[]): Promise<SourceMovie[]> {
    const out: SourceMovie[] = [];
    let failure: string | null = null;
    // a few at a time, so the old site is not hammered
    for (let i = 0; i < entries.length; i += 4) {
      const batch = await Promise.all(
        entries.slice(i, i + 4).map(async (e) => {
          if (this.movies.has(e.id)) return this.movies.get(e.id) ?? null;
          try {
            const movie = parseMovie(await get(`${BASE}/nshowmovie.html?movieid=${e.id}`), e);
            this.movies.set(e.id, movie);
            return movie;
          } catch (err) {
            failure = (err as Error).message;
            return null;
          }
        }),
      );
      for (const m of batch) if (m) out.push(m);
    }
    if (out.length === 0 && entries.length > 0) throw new Error(`no torrent on ${entries.length} film pages${failure ? ` (${failure})` : ''}`);
    return out;
  }

  async popular(page: number) {
    const entries = await this.entries();
    return this.details(entries.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE));
  }

  async search(term: string, page: number) {
    const words = term.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];
    const hits = (await this.entries()).filter((e) => words.every((w) => e.title.toLowerCase().includes(w)));
    return this.details(hits.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE));
  }
}
