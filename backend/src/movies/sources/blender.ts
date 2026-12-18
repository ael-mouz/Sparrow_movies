import type { MovieSource, SourceMovie } from './types.js';

/**
 * The Blender studio's open films, released under Creative Commons Attribution.
 * Their torrents are hosted by the WebTorrent project (webtorrent.io/free-torrents)
 * and carry web seeds, so they download even when no peer is online.
 */
const CC_BY = 'https://creativecommons.org/licenses/by/3.0/';
const CC_BY_4 = 'https://creativecommons.org/licenses/by/4.0/';

const film = (sourceId: string, title: string, year: number, genres: string[], summary: string, licenseUrl: string, popularity: number): SourceMovie => ({
  source: 'blender',
  sourceId,
  title,
  year,
  summary,
  coverUrl: null,
  genres,
  torrentUrl: `https://webtorrent.io/torrents/${sourceId}.torrent`,
  popularity,
  licenseUrl,
});

export const BLENDER_FILMS: SourceMovie[] = [
  film('sintel', 'Sintel', 2010, ['Animation', 'Fantasy'], 'A lonely young woman searches the world for the baby dragon she once rescued.', CC_BY, 900),
  film('big-buck-bunny', 'Big Buck Bunny', 2008, ['Animation', 'Comedy'], 'A gentle giant rabbit takes his revenge on three rodents who bully the forest creatures.', CC_BY, 800),
  film('tears-of-steel', 'Tears of Steel', 2012, ['Science Fiction'], 'A group of warriors and scientists gather in Amsterdam to save the world from destructive robots.', CC_BY, 700),
  film('cosmos-laundromat', 'Cosmos Laundromat', 2015, ['Animation', 'Comedy'], 'On a desolate island, a suicidal sheep called Franck meets a quirky salesman who offers him the gift of a lifetime.', CC_BY_4, 600),
];

export class BlenderSource implements MovieSource {
  readonly name = 'blender';

  async popular(page: number) {
    return page === 1 ? BLENDER_FILMS : [];
  }

  async search(term: string, page: number) {
    const words = term.toLowerCase().split(/\s+/).filter(Boolean);
    if (page !== 1 || words.length === 0) return [];
    return BLENDER_FILMS.filter((f) => words.every((w) => f.title.toLowerCase().includes(w)));
  }
}
