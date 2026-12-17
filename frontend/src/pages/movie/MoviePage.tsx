import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Clapperboard, Play, Ticket } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useSearchParams } from 'react-router';
import { useMe } from '../../auth/useAuth';
import { Cover, Rating } from '../../components/Poster';
import { api } from '../../lib/api';
import type { MovieDetails } from '../../lib/types';
import { CreateRoomForm } from '../rooms/CreateRoomForm';
import { Comments } from './Comments';
import { soloSeats } from '../../components/cinema/seats';
import { Player } from './Player';
import { Trailer } from './Trailer';

export function MoviePage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const me = useMe().data;
  const mode = params.get('play');
  const [hosting, setHosting] = useState(false);
  const [seat, setSeat] = useState({ row: 4, col: 5 });
  const movie = useQuery({ queryKey: ['movie', id], queryFn: () => api<MovieDetails>(`/movies/${encodeURIComponent(id)}`), retry: false });

  // play=1: the film (or its trailer when that's all there is), play=trailer: the trailer
  const setPlaying = (to: '1' | 'trailer' | null) => {
    const next = new URLSearchParams(params);
    if (to) next.set('play', to);
    else next.delete('play');
    setParams(next);
  };
  const m0 = movie.data;
  const showTrailer = !!m0?.trailerKey && (mode === 'trailer' || (mode === '1' && !m0.playable));
  const playing = !!m0 && (showTrailer || (mode === '1' && m0.playable));

  // the page behind the theater does not scroll
  useEffect(() => {
    if (!playing) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => void (document.body.style.overflow = prev);
  }, [playing]);

  if (movie.isPending) return <div className="-mt-16 h-[70vh] w-full animate-pulse bg-dusk" />;
  if (movie.isError) return <p className="m-auto p-6 text-haze">{t('movie.notFound')}</p>;
  const m = movie.data;
  const hours = m.runtimeMin ? `${Math.floor(m.runtimeMin / 60)}h ${m.runtimeMin % 60}m` : null;
  const backdrop = m.backdropUrl ?? m.coverUrl;
  const facts = [
    m.cast.directors.length > 0 && { k: t('movie.director'), v: m.cast.directors.join(', ') },
    m.cast.producers.length > 0 && { k: t('movie.producers'), v: m.cast.producers.slice(0, 3).join(', ') },
    m.language && { k: t('movie.language'), v: new Intl.DisplayNames([document.documentElement.lang || 'en'], { type: 'language' }).of(m.language) ?? m.language },
    m.subtitles.length > 0 && { k: t('movie.subtitles'), v: m.subtitles.map((s) => s.toUpperCase()).join(', ') },
  ].filter(Boolean) as { k: string; v: string }[];

  return (
    <article>
      {playing && (
        <div className="fixed inset-0 z-50 animate-[page-in_.25s_ease-out] bg-black">
          {showTrailer ? (
            <Trailer
              youtubeKey={m.trailerKey!}
              title={t('movie.trailerOf', { title: m.title })}
              topLeft={
                <button type="button" onClick={() => setPlaying(null)} className="grid size-10 place-items-center rounded-full bg-black/60 text-paper backdrop-blur hover:bg-paper/15" aria-label={t('player.close')}>
                  <ArrowLeft className="size-5" />
                </button>
              }
            />
          ) : (
          <Player
            movieId={m.id}
            userLanguage={me?.language ?? 'en'}
            seats={soloSeats(seat)}
            viewer={seat}
            onSelectSeat={(s) => setSeat({ row: s.row, col: s.col })}
            topLeft={
              <div className="flex items-center gap-3">
                <button type="button" onClick={() => setPlaying(null)} className="grid size-10 place-items-center rounded-full bg-black/50 text-paper backdrop-blur hover:bg-paper/15" aria-label={t('player.close')}>
                  <ArrowLeft className="size-5" />
                </button>
                <p className="truncate font-display text-lg font-bold">{m.title}</p>
              </div>
            }
          />
          )}
        </div>
      )}

      <header className="relative -mt-16 overflow-hidden">
        {backdrop && (
          <img src={backdrop} alt="" className={`absolute inset-0 size-full object-cover ${m.backdropUrl ? 'object-[50%_25%]' : 'scale-110 blur-2xl'}`} />
        )}
        <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(to_top,var(--color-night)_8%,rgb(19_15_24/0.7)_50%,rgb(19_15_24/0.45))]" />
        <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(to_right,rgb(19_15_24/0.95),rgb(19_15_24/0.4)_60%,transparent)]" />

        <div className="relative mx-auto flex w-full max-w-[90rem] flex-col gap-8 px-5 pb-12 pt-28 sm:px-10 md:flex-row md:items-end md:pb-16 md:pt-40">
          <Cover url={m.coverUrl} title={m.title} className="hidden aspect-[2/3] w-56 shrink-0 rounded-2xl shadow-2xl shadow-black/60 md:block lg:w-64" />
          <div className="min-w-0 max-w-3xl animate-[rise_.6s_var(--ease-out-soft)_both]">
            <h1 className="font-display text-4xl font-extrabold leading-[0.98] sm:text-6xl">{m.title}</h1>
            <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 font-semibold text-paper/80">
              {m.year && <span className="tabular-nums">{m.year}</span>}
              {hours && <span>{hours}</span>}
              <Rating value={m.rating} />
              {m.watched && <span className="text-lamp">{t('library.watched')}</span>}
            </p>
            {m.genres.length > 0 && (
              <ul className="mt-4 flex flex-wrap gap-2">
                {m.genres.map((g) => (
                  <li key={g} className="rounded-full bg-paper/10 px-3 py-1 text-[0.8125rem] font-semibold text-paper/85 backdrop-blur">{g}</li>
                ))}
              </ul>
            )}
            {m.summary && <p className="mt-5 max-w-2xl text-base leading-relaxed text-paper/80 sm:text-lg">{m.summary}</p>}
            <div className="mt-8 flex flex-wrap gap-3">
              {m.playable ? (
                <button type="button" onClick={() => setPlaying('1')} className="btn btn-lamp h-12 px-7 text-base">
                  <Play aria-hidden="true" className="size-5 fill-night" /> {m.watched ? t('movie.watchAgain') : t('movie.watch')}
                </button>
              ) : m.trailerKey ? (
                <button type="button" onClick={() => setPlaying('trailer')} className="btn btn-lamp h-12 px-7 text-base">
                  <Play aria-hidden="true" className="size-5 fill-night" /> {t('movie.watchTrailer')}
                </button>
              ) : null}
              {m.playable && m.trailerKey && (
                <button type="button" onClick={() => setPlaying('trailer')} className="btn btn-soft h-12 px-6 text-base backdrop-blur">
                  <Clapperboard aria-hidden="true" className="size-5" /> {t('movie.trailer')}
                </button>
              )}
              {m.playable && (
                <button type="button" onClick={() => setHosting(true)} className="btn btn-soft h-12 px-6 text-base backdrop-blur">
                  <Ticket aria-hidden="true" className="size-5" /> {t('movie.hostRoom')}
                </button>
              )}
            </div>
            {!m.playable && <p className="mt-4 max-w-xl text-sm text-haze">{t('movie.trailerOnly')}</p>}
          </div>
        </div>
      </header>
      {hosting && <CreateRoomForm movieId={m.id} movieTitle={m.title} onCancel={() => setHosting(false)} />}

      <div className="mx-auto grid w-full max-w-[90rem] gap-12 px-5 pt-6 sm:px-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-12">
          {m.cast.actors.length > 0 && (
            <section aria-labelledby="cast-title">
              <h2 id="cast-title" className="mb-5 font-display text-2xl font-bold">{t('movie.cast')}</h2>
              <ul className="no-scrollbar -mx-5 flex gap-5 overflow-x-auto px-5 pb-2 sm:mx-0 sm:px-0">
                {m.cast.actors.map((a) => (
                  <li key={`${a.name}-${a.character}`} className="w-28 shrink-0">
                    <Cover url={a.photoUrl} title={a.name.slice(0, 1)} className="aspect-square w-28 rounded-2xl" />
                    <p className="mt-2 text-sm font-semibold leading-tight">{a.name}</p>
                    {a.character && <p className="mt-0.5 text-[0.8125rem] leading-tight text-haze">{a.character}</p>}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <Comments movieId={m.id} />
        </div>
        {facts.length > 0 && (
          <aside>
            <dl className="flex flex-col gap-5 border-l border-line pl-6 text-[0.9375rem]">
              {facts.map((f) => (
                <div key={f.k}>
                  <dt className="text-sm text-haze">{f.k}</dt>
                  <dd className="mt-0.5 font-semibold">{f.v}</dd>
                </div>
              ))}
            </dl>
          </aside>
        )}
      </div>
    </article>
  );
}
