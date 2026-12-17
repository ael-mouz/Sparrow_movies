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
  /** the item's own licence, when the source states one */
  licenseUrl?: string | null;
  /** kept in the catalog but never listed or played (no open licence we can see) */
  hidden?: boolean;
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

const QUALITY = /\b(?:2160p|1080p|720p|480p|360p|4k|uhd|hd|hdrip|web-?dl|webrip|bluray|brrip|dvdrip|x264|x265|hevc|aac)\b/gi;

/**
 * An upload's title as a person would write it, so TMDb can match it:
 * "The Shadows Edge 捕风追影☯ (720p)" -> "The Shadows Edge".
 */
export function cleanTitle(raw: string): string {
  let t = raw.normalize('NFKC');
  t = t.replace(/\[[^\]]*\]|\((?:[^)]*?(?:p|rip|dl|hd|4k|subs?|dub|full movie|official)[^)]*)\)/gi, ' ');
  t = t.replace(QUALITY, ' ');
  // a Latin title with another script beside it keeps the Latin part
  if (/[A-Za-z]{3}/.test(t)) t = t.replace(/[^\p{Script=Latin}\p{N}\s'’:,.!?&-]+/gu, ' ');
  t = t.replace(/[_]+/g, ' ').replace(/\s+[-–|:]\s*$/, '').replace(/\s+/g, ' ').trim();
  return t || raw.trim();
}
