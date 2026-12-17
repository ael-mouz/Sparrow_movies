/**
 * Dev only: puts a few public-domain classics in the catalog so the library has something to
 * show when the external sources can't be reached. Run: npm run seed:demo --workspace backend
 */
import { loadEnv } from '../config/env.js';
import { MoviesRepo } from '../movies/repo.js';
import { closePool, getPool } from './pool.js';

const classics: [string, string, number, string[], number][] = [
  ['night_of_the_living_dead', 'Night of the Living Dead', 1968, ['Horror'], 9000],
  ['his_girl_friday', 'His Girl Friday', 1940, ['Comedy', 'Romance'], 7000],
  ['nosferatu', 'Nosferatu', 1922, ['Horror'], 8500],
  ['the_general', 'The General', 1926, ['Comedy', 'Action'], 6000],
  ['charade', 'Charade', 1963, ['Thriller', 'Romance'], 7500],
  ['metropolis', 'Metropolis', 1927, ['Science Fiction', 'Drama'], 8000],
  ['the_kid', 'The Kid', 1921, ['Comedy', 'Drama'], 5000],
  ['plan_9', 'Plan 9 from Outer Space', 1957, ['Science Fiction'], 4000],
  ['detour', 'Detour', 1945, ['Crime', 'Thriller'], 3000],
  ['sherlock_jr', 'Sherlock Jr.', 1924, ['Comedy'], 4500],
  ['the_little_shop_of_horrors', 'The Little Shop of Horrors', 1960, ['Comedy', 'Horror'], 5500],
  ['carnival_of_souls', 'Carnival of Souls', 1962, ['Horror'], 4200],
  ['dementia_13', 'Dementia 13', 1963, ['Horror', 'Thriller'], 2500],
  ['the_last_man_on_earth', 'The Last Man on Earth', 1964, ['Horror', 'Science Fiction'], 6500],
];

const env = loadEnv();
const db = getPool(env.DATABASE_URL);
await new MoviesRepo(db).upsertMany(
  classics.map(([id, title, year, genres, popularity]) => ({
    source: 'archive',
    sourceId: id,
    title,
    year,
    summary: null,
    coverUrl: `https://archive.org/services/img/${id}`,
    genres,
    torrentUrl: `https://archive.org/download/${id}/${id}_archive.torrent`,
    popularity,
  })),
);
console.log(`Seeded ${classics.length} demo films`);
await closePool();
