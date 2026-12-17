import { TMDB_LISTS, type Tmdb, type TmdbList } from './metadata/tmdb.js';
import type { LibraryQuery, MovieRow, MoviesRepo } from './repo.js';
import type { MovieSource } from './sources/types.js';

const SEARCH_CACHE_MS = 10 * 60_000;
const CATALOG_REFRESH_MS = 6 * 60 * 60_000;
/** How long to wait before looking for unmatched films again once all are matched. */
const IDLE_MS = 30 * 60_000;
const CATALOG_PAGES = 3;
const SOURCE_WAIT_MS = 1500;

/**
 * Keeps a local catalog of what the external sources offer, so the library can be
 * sorted, filtered and paged in SQL. Searches always ask every source too.
 */
export class Library {
  private readonly searched = new Map<string, number>();
  private timers: NodeJS.Timeout[] = [];
  private enriching = false;
  /** Nothing left to enrich: stay quiet until then so the database can sleep. */
  private idleUntil = 0;

  constructor(
    private readonly repo: MoviesRepo,
    private readonly sources: MovieSource[],
    private readonly tmdb: Tmdb | null,
    private readonly log: (msg: string) => void = (m) => console.info(`[library] ${m}`),
  ) {}

  start(): void {
    void this.refreshCatalog();
    this.timers.push(setInterval(() => void this.refreshCatalog(), CATALOG_REFRESH_MS));
    if (this.tmdb) this.timers.push(setInterval(() => void this.enrichSome(), 5000));
  }

  stop(): void {
    this.timers.forEach(clearInterval);
    this.timers = [];
  }

  async refreshCatalog(): Promise<void> {
    await this.refreshLists();
    for (let page = 1; page <= CATALOG_PAGES; page++) {
      await Promise.all(
        this.sources.map(async (s) => {
          try {
            await this.repo.upsertMany(await s.popular(page));
          this.idleUntil = 0;
          } catch (err) {
            this.log(`catalog: ${s.name} page ${page} unavailable (${(err as Error).message})`);
          }
        }),
      );
    }
  }

  /** TMDb's lists of films in cinemas, coming soon and popular (two pages each). */
  async refreshLists(): Promise<void> {
    if (!this.tmdb) return;
    for (const list of Object.keys(TMDB_LISTS) as TmdbList[]) {
      try {
        const films = [...(await this.tmdb.list(list, 1)), ...(await this.tmdb.list(list, 2))];
        await this.repo.upsertMany(films);
        this.idleUntil = 0;
        await this.repo.setList(list, films);
      } catch (err) {
        this.log(`tmdb ${list}: ${(err as Error).message}`);
      }
    }
  }

  /** Asks every source for `term` (once per term and page every 10 minutes) and stores the results. */
  async searchSources(term: string, page: number): Promise<void> {
    const key = `${term.toLowerCase()}|${page}`;
    if ((this.searched.get(key) ?? 0) > Date.now()) return;
    this.searched.set(key, Date.now() + SEARCH_CACHE_MS);
    if (this.searched.size > 5000) this.searched.clear();
    await Promise.all(
      this.sources.map(async (s) => {
        try {
          await this.repo.upsertMany(await s.search(term, page));
          this.idleUntil = 0;
        } catch (err) {
          this.log(`search: ${s.name} unavailable (${(err as Error).message})`);
        }
      }),
    );
  }

  async browse(q: LibraryQuery, page: number) {
    // the other sources get a moment to answer; whatever arrives later shows on the next search
    if (q.q) await Promise.race([this.searchSources(q.q, page), new Promise((r) => setTimeout(r, SOURCE_WAIT_MS).unref())]);
    return this.repo.library(q);
  }

  async enrich(movie: MovieRow): Promise<void> {
    if (!this.tmdb || movie.enriched_at) return;
    try {
      await this.repo.applyEnrichment(movie.id, await this.tmdb.find(movie.title, movie.year, movie.tmdb_id));
    } catch (err) {
      this.log(`tmdb: ${(err as Error).message}`);
    }
  }

  private async enrichSome(): Promise<void> {
    if (this.enriching || Date.now() < this.idleUntil) return;
    this.enriching = true;
    try {
      const batch = await this.repo.needingEnrichment(15);
      if (batch.length === 0) this.idleUntil = Date.now() + IDLE_MS;
      for (const m of batch) {
        await this.enrich(m);
        await new Promise((r) => setTimeout(r, 300));
      }
    } finally {
      this.enriching = false;
    }
  }
}
