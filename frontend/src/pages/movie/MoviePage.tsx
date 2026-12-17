import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { useMe } from '../../auth/useAuth';
import { Cover, Rating } from '../../components/Poster';
import { api } from '../../lib/api';
import type { MovieDetails } from '../../lib/types';
import { Comments } from './Comments';
import { CreateRoomForm } from '../rooms/CreateRoomForm';
import { Player } from './Player';

export function MoviePage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const me = useMe().data;
  const [playing, setPlaying] = useState(false);
  const [hosting, setHosting] = useState(false);
  const movie = useQuery({ queryKey: ['movie', id], queryFn: () => api<MovieDetails>(`/movies/${encodeURIComponent(id)}`), retry: false });

  if (movie.isPending) return <div className="mx-auto my-8 h-96 w-full max-w-6xl animate-pulse rounded-2xl bg-white/5" />;
  if (movie.isError) return <p className="glass m-auto p-6">{t('movie.notFound')}</p>;
  const m = movie.data;
  const hours = m.runtimeMin ? `${Math.floor(m.runtimeMin / 60)}h ${m.runtimeMin % 60}min` : null;

  return (
    <article className="mx-auto flex w-full max-w-6xl flex-col gap-6 py-4">
      {playing ? (
        <Player movieId={m.id} userLanguage={me?.language ?? 'en'} />
      ) : null}

      <section className="glass relative overflow-hidden p-5 sm:p-8">
        <div className="flex flex-col gap-6 md:flex-row">
          <Cover url={m.coverUrl} title={m.title} className="aspect-[2/3] w-40 shrink-0 self-center rounded-xl shadow-xl md:w-56 md:self-start" />
          <div className="flex min-w-0 flex-1 flex-col gap-4">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h1 className="text-2xl font-semibold sm:text-3xl">
                {m.title} {m.year && <span className="text-base font-normal text-white/60">{m.year}</span>}
              </h1>
              <Rating value={m.rating} />
            </div>
            {m.summary && <p className="leading-relaxed text-white/80">{m.summary}</p>}
            <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
              {hours && (<div><dt className="text-white/50">{t('movie.length')}</dt><dd>{hours}</dd></div>)}
              {m.language && (<div><dt className="text-white/50">{t('movie.language')}</dt><dd className="uppercase">{m.language}</dd></div>)}
              {m.cast.directors.length > 0 && (<div><dt className="text-white/50">{t('movie.director')}</dt><dd>{m.cast.directors.join(', ')}</dd></div>)}
              {m.cast.producers.length > 0 && (<div><dt className="text-white/50">{t('movie.producers')}</dt><dd>{m.cast.producers.join(', ')}</dd></div>)}
              {m.subtitles.length > 0 && (<div><dt className="text-white/50">{t('movie.subtitles')}</dt><dd className="uppercase">{m.subtitles.join(', ')}</dd></div>)}
            </dl>
            {m.genres.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {m.genres.map((g) => (
                  <li key={g} className="rounded-full border border-white/30 px-3 py-1 text-xs">{g}</li>
                ))}
              </ul>
            )}
            <div className="mt-auto flex flex-wrap gap-3">
              {!playing && (
                <button type="button" onClick={() => setPlaying(true)}
                  className="flex w-fit items-center gap-2 rounded-full bg-curtain px-6 py-3 font-medium shadow-lg shadow-curtain/30 hover:bg-curtain-light">
                  <span aria-hidden="true">▶</span> {m.watched ? t('movie.watchAgain') : t('movie.watch')}
                </button>
              )}
              {!hosting && (
                <button type="button" onClick={() => setHosting(true)} className="glass flex w-fit items-center gap-2 rounded-full px-6 py-3 font-medium hover:bg-white/10">
                  <span aria-hidden="true">🎟</span> {t('movie.hostRoom')}
                </button>
              )}
            </div>
            {hosting && <CreateRoomForm movieId={m.id} movieTitle={m.title} onCancel={() => setHosting(false)} />}
          </div>
        </div>
      </section>

      {m.cast.actors.length > 0 && (
        <section aria-labelledby="cast-title" className="glass p-5 sm:p-6">
          <h2 id="cast-title" className="mb-4 text-lg font-semibold">{t('movie.cast')}</h2>
          <ul className="flex gap-4 overflow-x-auto pb-2">
            {m.cast.actors.map((a) => (
              <li key={`${a.name}-${a.character}`} className="w-24 shrink-0 text-center">
                <Cover url={a.photoUrl} title={a.name.slice(0, 1)} className="mx-auto size-20 rounded-full" />
                <p className="mt-2 text-xs font-semibold">{a.name}</p>
                {a.character && <p className="text-[11px] text-white/50">{a.character}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <Comments movieId={m.id} />
    </article>
  );
}
