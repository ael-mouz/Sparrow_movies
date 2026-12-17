import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Clapperboard, Play, RotateCcw, Ticket } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams, useSearchParams } from 'react-router';
import { useMe } from '../../auth/useAuth';
import { Cover, Rating } from '../../components/Poster';
import { api } from '../../lib/api';
import type { MovieCard, MovieDetails, MovieExtras } from '../../lib/types';
import { About, Facts, Gallery, MoreLikeThis, Reviews, Scores, Videos, WhereToWatch } from './FilmSections';
import { useImageTone } from '../../lib/useImageTone';
import { Stars } from '../../components/Stars';
import { WatchlistButton } from '../../components/WatchlistButton';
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
  const shelves = useQuery({ queryKey: ['library-rows'], queryFn: () => api<{ rows: { id: string; items: MovieCard[] }[] }>('/library/rows'), staleTime: 5 * 60_000 });
  const extras = useQuery({
    queryKey: ['extras', id],
    queryFn: () => api<{ extras: MovieExtras | null }>(`/movies/${encodeURIComponent(id)}/extras`),
    staleTime: 60 * 60_000,
    enabled: movie.isSuccess,
  });
  const [videoKey, setVideoKey] = useState<string | null>(null);
  const tone = useImageTone(movie.data?.backdropUrl ?? movie.data?.coverUrl);

  // play=1: the film (or its trailer when that's all there is), play=trailer: the trailer
  const setPlaying = (to: '1' | 'trailer' | null) => {
    const next = new URLSearchParams(params);
    if (to) next.set('play', to);
    else next.delete('play');
    if (to !== 'trailer') setVideoKey(null);
    setParams(next);
  };
  const m0 = movie.data;
  const showTrailer = (!!m0?.trailerKey || !!videoKey) && (mode === 'trailer' || (mode === '1' && !m0?.playable));
  const playing = !!m0 && (showTrailer || (mode === '1' && m0.playable));

  // the page behind the theater does not scroll
  useEffect(() => {
    if (!playing) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => void (document.body.style.overflow = prev);
  }, [playing]);

  if (movie.isPending) return <div className="-mt-[4.5rem] h-[100svh] w-full animate-pulse bg-dusk" />;
  if (movie.isError) return <p className="m-auto p-6 text-haze">{t('movie.notFound')}</p>;
  const m = movie.data;
  const hours = m.runtimeMin ? `${Math.floor(m.runtimeMin / 60)}h ${m.runtimeMin % 60}m` : null;
  const today = new Date().toISOString().slice(0, 10);
  const upcoming = !!m.releaseDate && m.releaseDate > today;
  const p = m.personal;
  const resume = p?.progress && m.playable ? p.progress.position : 0;
  const upNext = shelves.data?.rows.find((r) => r.id === 'free')?.items.find((x) => x.id !== m.id && !x.watched) ?? null;
  const x = extras.data?.extras ?? null;
  const longTitle = m.title.length > 38 ? 'text-4xl sm:text-5xl' : m.title.length > 22 ? 'text-5xl sm:text-6xl' : 'text-5xl sm:text-7xl';
  const facts = [
    m.releaseDate && { k: upcoming ? t('movie.outOn') : t('movie.released'), v: new Date(m.releaseDate).toLocaleDateString(document.documentElement.lang || 'en', { day: 'numeric', month: 'long', year: 'numeric' }) },
    m.cast.directors.length > 0 && {
      k: t('movie.director'),
      v: m.cast.directors.map((d, i) => (
        <span key={d}>
          {i > 0 && ', '}
          {m.cast.directorIds[i] ? <Link to={`/people/${m.cast.directorIds[i]}`} className="draw-line">{d}</Link> : d}
        </span>
      )),
    },
    hours && { k: t('movie.runtime'), v: hours },
    m.cast.producers.length > 0 && { k: t('movie.producers'), v: m.cast.producers.slice(0, 3).join(', ') },
    m.language && { k: t('movie.language'), v: new Intl.DisplayNames([document.documentElement.lang || 'en'], { type: 'language' }).of(m.language) ?? m.language },
    m.subtitles.length > 0 && { k: t('movie.subtitles'), v: m.subtitles.map((s) => s.toUpperCase()).join(', ') },
  ].filter(Boolean) as { k: string; v: ReactNode }[];

  return (
    <article style={{ ['--tone' as string]: tone ?? 'transparent' }} className="bg-[radial-gradient(80rem_50rem_at_20%_0%,color-mix(in_srgb,var(--tone)_22%,transparent),transparent_70%)]">
      {playing && (
        <div className="fixed inset-0 z-50 animate-[page-in_.25s_ease-out] bg-black">
          {showTrailer ? (
            <Trailer
              youtubeKey={videoKey ?? m.trailerKey!}
              title={t('movie.trailerOf', { title: m.title })}
              topLeft={
                <button type="button" onClick={() => setPlaying(null)} className="grid size-11 place-items-center rounded-full bg-black/60 text-paper backdrop-blur hover:bg-paper/15" aria-label={t('player.close')}>
                  <ArrowLeft aria-hidden="true" className="size-5" />
                </button>
              }
            />
          ) : (
            <Player
              movieId={m.id}
              userLanguage={me?.language ?? 'en'}
              seats={soloSeats(seat)}
              viewer={seat}
              startAt={resume}
              upNext={upNext}
              onSelectSeat={(s) => setSeat({ row: s.row, col: s.col })}
              topLeft={
                <div className="flex items-center gap-3">
                  <button type="button" onClick={() => setPlaying(null)} className="grid size-11 place-items-center rounded-full bg-black/50 text-paper backdrop-blur hover:bg-paper/15" aria-label={t('player.close')}>
                    <ArrowLeft aria-hidden="true" className="size-5" />
                  </button>
                  <p className="truncate text-lg">{m.title}</p>
                </div>
              }
            />
          )}
        </div>
      )}

      <header className={`relative -mt-[4.5rem] flex items-end overflow-hidden ${m.backdropUrl ? 'min-h-[100svh]' : 'min-h-[80svh]'}`}>
        {m.backdropUrl ? (
          <img src={m.backdropUrl} alt="" fetchPriority="high" style={{ viewTransitionName: `film-${m.id}` }} className="absolute inset-0 size-full animate-[lamp-on_1.2s_var(--ease-out-soft)_both] object-cover object-[50%_25%]" />
        ) : (
          // no wide picture: a lit wall in the poster's own colour, never a blown-up poster
          <div aria-hidden="true" className="film-wall absolute inset-0" />
        )}
        <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(to_top,var(--color-night)_6%,rgb(21_16_12/0.72)_45%,rgb(21_16_12/0.35))]" />
        <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(to_right,rgb(21_16_12/0.95),rgb(21_16_12/0.35)_62%,transparent)]" />

        <div className="wrap relative grid gap-8 pb-14 pt-32 md:grid-cols-12 md:items-end md:pb-20">
          <Cover url={m.coverUrl} title={m.title} className="mx-auto aspect-[2/3] w-40 rounded-2xl shadow-2xl shadow-black/60 sm:w-48 md:col-span-3 md:w-full" />
          <div className="min-w-0 animate-[rise_.6s_var(--ease-out-soft)_both] md:col-span-8 md:col-start-5">
            <h1 className={`text-balance ${longTitle}`}>{m.title}</h1>
            {x?.originalTitle && <p className="mt-2 text-paper/60">{x.originalTitle}</p>}
            <p className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 text-paper/80">
              {m.year && <span className="font-mono tabular">{m.year}</span>}
              {hours && <span className="font-mono tabular">{hours}</span>}
              <Rating value={m.rating} className="text-paper/80" />
              {p?.community.average != null && (
                <span className="text-sm">{t('movie.community', { average: p.community.average.toFixed(1), count: p.community.count })}</span>
              )}
            </p>
            {m.genres.length > 0 && (
              <ul className="mt-4 flex flex-wrap gap-2">
                {m.genres.map((g) => (
                  <li key={g}>
                    <Link to={`/library?genre=${encodeURIComponent(g)}`} className="inline-flex min-h-9 items-center rounded-full bg-paper/10 px-3 text-[0.8125rem] text-paper/85 backdrop-blur transition hover:bg-paper/20">{g}</Link>
                  </li>
                ))}
              </ul>
            )}
            {(x?.tagline || m.summary) && (
              <p className="mt-5 line-clamp-3 max-w-2xl text-base leading-relaxed text-paper/80 sm:text-lg">
                {x?.tagline ?? m.summary}
              </p>
            )}
            {m.summary && m.summary.length > 220 && (
              <a href="#about" className="draw-line mt-2 inline-flex min-h-11 items-center text-[0.9375rem] text-lamp">{t('movie.readMore')}</a>
            )}
            <div className="mt-8 flex flex-wrap gap-3">
              {m.playable ? (
                <button type="button" onClick={() => setPlaying('1')} className="btn btn-lamp h-12 px-7 text-base">
                  {resume ? <RotateCcw aria-hidden="true" className="size-5" /> : <Play aria-hidden="true" className="size-5 fill-night" />}
                  {resume ? t('movie.resume', { time: `${Math.floor(resume / 60)}m` }) : m.watched ? t('movie.watchAgain') : t('movie.watch')}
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
              {p && <WatchlistButton movieId={m.id} inList={p.inWatchlist} remind={p.remind} upcoming={upcoming} className="btn btn-quiet h-12 px-4 text-base" />}
            </div>
            {!m.playable && <p className="mt-4 max-w-xl text-sm text-haze">{t('movie.trailerOnly')}</p>}
          </div>
        </div>
      </header>
      {hosting && <CreateRoomForm movieId={m.id} movieTitle={m.title} onCancel={() => setHosting(false)} />}

      <div className="wrap flex flex-col gap-14 pb-10 pt-8">
        <Scores m={m} x={x} />
        <div className="grid gap-14 lg:grid-cols-12">
          <div className="flex min-w-0 flex-col gap-14 lg:col-span-8">
            <About m={m} x={x} />
            {p && !upcoming && (
              <section aria-labelledby="rate-title" className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-dusk/80 p-5 ring-1 ring-line">
                <div>
                  <h2 id="rate-title" className="text-xl">{t('movie.rateTitle')}</h2>
                  <p className="mt-1 text-sm text-haze">{p.myRating ? t('movie.youGave', { count: p.myRating }) : t('movie.rateHelp')}</p>
                </div>
                <Stars movieId={m.id} value={p.myRating} />
              </section>
            )}
            <WhereToWatch m={m} x={x} />
            {m.cast.actors.length > 0 && (
              <section aria-labelledby="cast-title">
                <h2 id="cast-title" className="mb-5 text-2xl sm:text-3xl">{t('movie.cast')}</h2>
                <ul className="no-scrollbar -mx-[var(--gut)] flex gap-5 overflow-x-auto px-[var(--gut)] pb-2 lg:mx-0 lg:px-0">
                  {m.cast.actors.map((a) => {
                    const inner = (
                      <>
                        <span className="zoom-frame block rounded-2xl"><Cover url={a.photoUrl} title={a.name.slice(0, 1)} className="aspect-square w-28 rounded-2xl" /></span>
                        <span className="mt-2 block text-sm leading-tight text-paper">{a.name}</span>
                        {a.character && <span className="mt-0.5 block text-[0.8125rem] leading-tight text-haze">{a.character}</span>}
                      </>
                    );
                    return (
                      <li key={`${a.name}-${a.character}`} className="w-28 shrink-0">
                        {a.personId ? <Link to={`/people/${a.personId}`} viewTransition className="lift block rounded-2xl">{inner}</Link> : inner}
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
            <Gallery x={x} title={m.title} />
            <Videos x={x} onPlay={(key) => { setVideoKey(key); setPlaying('trailer'); }} />
            <Reviews x={x} />
          </div>
          <Facts m={m} x={x} extraFacts={facts} />
        </div>
        <MoreLikeThis x={x} />
        <div className="max-w-3xl"><Comments movieId={m.id} /></div>
      </div>
    </article>
  );
}
