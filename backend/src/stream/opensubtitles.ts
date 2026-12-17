import { z } from 'zod';
import type { DownloadManager } from './manager.js';
import { srtToVtt } from './subtitles.js';

/**
 * OpenSubtitles REST API (free key): https://opensubtitles.stoplight.io/docs/opensubtitles-api
 * NOT YET VERIFIED live (the host was unreachable from the dev sandbox).
 */
const BASE = 'https://api.opensubtitles.com/api/v1';

const searchSchema = z.object({
  data: z.array(
    z.object({
      attributes: z.object({
        language: z.string(),
        files: z.array(z.object({ file_id: z.number() })),
      }),
    }),
  ),
});
const downloadSchema = z.object({ link: z.url() });

export function openSubtitles(apiKey: string, downloads: DownloadManager) {
  const headers = { 'Api-Key': apiKey, 'User-Agent': 'Sparrow v0.1', Accept: 'application/json' };
  return async (movie: { id: string; imdb_id: string | null }, langs: string[]) => {
    const imdb = movie.imdb_id?.replace(/^tt/, '');
    if (!imdb || !/^\d+$/.test(imdb)) return;
    const qs = new URLSearchParams({ imdb_id: imdb, languages: langs.join(',') });
    const res = await fetch(`${BASE}/subtitles?${qs}`, { headers, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`OpenSubtitles search answered ${res.status}`);
    const found = searchSchema.parse(await res.json()).data;
    for (const lang of langs) {
      const fileId = found.find((d) => d.attributes.language === lang)?.attributes.files[0]?.file_id;
      if (!fileId) continue;
      const dl = await fetch(`${BASE}/download`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ file_id: fileId, sub_format: 'srt' }),
        signal: AbortSignal.timeout(8000),
      });
      if (!dl.ok) throw new Error(`OpenSubtitles download answered ${dl.status}`);
      const { link } = downloadSchema.parse(await dl.json());
      const srt = await fetch(link, { signal: AbortSignal.timeout(15_000) });
      if (!srt.ok) continue;
      const text = await srt.text();
      if (text.length > 2 * 1024 * 1024) continue;
      await downloads.saveSubtitle(movie.id, lang, srtToVtt(text));
    }
  };
}
