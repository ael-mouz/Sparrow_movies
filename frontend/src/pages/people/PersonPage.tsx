import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { Cover, Poster } from '../../components/Poster';
import { api } from '../../lib/api';
import type { Person } from '../../lib/types';

/** An actor or director: their photo and story, then their films as a timeline by year. */
export function PersonPage() {
  const { t, i18n } = useTranslation();
  const { id = '' } = useParams();
  const person = useQuery({ queryKey: ['person', id], queryFn: () => api<Person>(`/people/${encodeURIComponent(id)}`), retry: false });
  if (person.isPending) return <div className="wrap py-16"><div className="h-80 animate-pulse rounded-2xl bg-dusk" /></div>;
  if (person.isError) return <p className="m-auto p-6 text-haze">{t('people.notFound')}</p>;
  const p = person.data;
  const byYear = new Map<string, typeof p.films>();
  for (const f of p.films) {
    const y = f.releaseDate?.slice(0, 4) ?? String(f.year ?? '');
    byYear.set(y || t('library.unknownYear'), [...(byYear.get(y || t('library.unknownYear')) ?? []), f]);
  }
  const date = (d: string) => new Date(d).toLocaleDateString(i18n.language, { day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <div className="wrap pb-12 pt-10">
      <header className="grid gap-8 md:grid-cols-12">
        <Cover url={p.photoUrl} title={p.name.slice(0, 1)} className="aspect-[4/5] w-full max-w-xs rounded-2xl md:col-span-4 md:max-w-none lg:col-span-3" />
        <div className="md:col-span-8 lg:col-span-7 lg:col-start-5">
          {p.knownFor && <p className="text-sm text-lamp">{p.knownFor}</p>}
          <h1 className="mt-2 text-5xl sm:text-6xl">{p.name}</h1>
          <p className="mt-4 text-haze">
            {p.birthday && <span>{t('people.born', { date: date(p.birthday) })}</span>}
            {p.placeOfBirth && <span>{t('people.in', { place: p.placeOfBirth })}</span>}
            {p.deathday && <span> {t('people.died', { date: date(p.deathday) })}</span>}
          </p>
          {p.biography && <p className="mt-6 line-clamp-[10] max-w-[62ch] whitespace-pre-line leading-relaxed text-paper/80">{p.biography}</p>}
        </div>
      </header>

      <section aria-labelledby="films-title" className="mt-16">
        <h2 id="films-title" className="text-3xl">{t('people.films', { count: p.films.length })}</h2>
        <ol className="mt-8 flex flex-col gap-10">
          {[...byYear.entries()].map(([year, films]) => (
            <li key={year} className="grid gap-4 border-t border-line pt-6 md:grid-cols-12">
              <p className="font-mono text-2xl tabular text-haze md:col-span-2">{year}</p>
              <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 md:col-span-10 lg:grid-cols-5">
                {films.map((f) => (
                  <li key={f.id}><Poster movie={f} /></li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
