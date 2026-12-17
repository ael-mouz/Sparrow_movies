import path from 'node:path';

const LANGS: Record<string, string> = {
  en: 'en', eng: 'en', english: 'en',
  fr: 'fr', fre: 'fr', fra: 'fr', french: 'fr', francais: 'fr',
  es: 'es', spa: 'es', spanish: 'es',
  de: 'de', ger: 'de', deu: 'de', german: 'de',
  it: 'it', ita: 'it', italian: 'it',
  pt: 'pt', por: 'pt', portuguese: 'pt',
  ar: 'ar', ara: 'ar', arabic: 'ar',
};

export const SUBTITLE_EXT = /\.(srt|vtt)$/i;

/** Guesses the language of a subtitle file from its name ("Movie.en.srt", "english.srt"); English if unknown. */
export function subtitleLanguage(file: string): string {
  const base = path.basename(file).toLowerCase().replace(SUBTITLE_EXT, '');
  const parts = base.split(/[^a-z]+/).filter(Boolean).reverse();
  for (const p of parts) if (LANGS[p]) return LANGS[p];
  return 'en';
}

/** SRT -> WebVTT. Also strips any markup except the basic tags browsers render safely. */
export function srtToVtt(input: string): string {
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (text.startsWith('WEBVTT')) return `${text}\n`;
  const cues = text
    .split(/\n{2,}/)
    .map((block) => {
      const lines = block.split('\n');
      const timeIdx = lines.findIndex((l) => l.includes('-->'));
      if (timeIdx < 0) return null;
      const time = lines[timeIdx]!.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
      const body = lines
        .slice(timeIdx + 1)
        .join('\n')
        .replace(/<(?!\/?(?:b|i|u)>)[^>]*>/gi, '');
      return `${time}\n${body}`;
    })
    .filter(Boolean);
  return `WEBVTT\n\n${cues.join('\n\n')}\n`;
}
