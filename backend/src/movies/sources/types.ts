/** A video as an external source describes it, before metadata enrichment. */
export interface SourceMovie {
  source: string;
  sourceId: string;
  title: string;
  year: number | null;
  summary: string | null;
  coverUrl: string | null;
  genres: string[];
  /** null: nothing to stream, only the trailer */
  torrentUrl: string | null;
  /** downloads, seeders… whatever the source ranks by; higher is more popular */
  popularity: number;
  tmdbId?: number;
  releaseDate?: string | null;
}

export interface MovieSource {
  readonly name: string;
  popular(page: number): Promise<SourceMovie[]>;
  search(query: string, page: number): Promise<SourceMovie[]>;
}

export const SOURCE_TIMEOUT_MS = 8000;

/** "The Movie (1968) [720p]" -> { title: "The Movie", year: 1968 } */
export function splitTitleYear(raw: string): { title: string; year: number | null } {
  const yearMatch = /[([\s.](19\d{2}|20\d{2})[)\]\s.]/.exec(` ${raw} `);
  const year = yearMatch ? Number(yearMatch[1]) : null;
  let title = raw;
  if (yearMatch) title = raw.slice(0, Math.max(0, (yearMatch.index ?? 0) - 1)) || raw;
  title = title
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .replace(/[._]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return { title: title || raw.trim(), year };
}
