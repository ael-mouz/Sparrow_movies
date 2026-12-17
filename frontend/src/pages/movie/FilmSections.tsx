import { ChevronLeft, ChevronRight, ExternalLink, Play } from 'lucide-react';
import { Scroller } from '../../components/Scroller';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Cover } from '../../components/Poster';
import type { MovieDetails, MovieExtras, Provider } from '../../lib/types';
import { Row } from '../library/Row';

const lang = () => document.documentElement.lang || 'en';
const money = (n: number) => new Intl.NumberFormat(lang(), { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 }).format(n);
const region = (code: string) => {
  try {
    return new Intl.DisplayNames([lang()], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
};

/** Long text shows six lines, then opens in place. */
export function ReadMore({ children, lines = 6 }: { children: ReactNode; lines?: number }) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  useLayoutEffect(() => {
    const el = box.current;
    if (el) setLong(el.scrollHeight > el.clientHeight + 4);
  }, [children]);
  return (
    <div>
      <div ref={box} style={open ? undefined : { WebkitLineClamp: lines, display: '-webkit-box', WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
        {children}
      </div>
      {(long || open) && (
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="draw-line mt-3 min-h-11 text-[0.9375rem] text-lamp">
          {open ? t('movie.readLess') : t('movie.readMore')}
        </button>
      )}
    </div>
  );
}

/** Every score we have, side by side: TMDb, IMDb, Rotten Tomatoes, Metacritic and Gloam's own viewers. */
export function Scores({ m, x }: { m: MovieDetails; x: MovieExtras | null }) {
  const { t } = useTranslation();
  const c = m.personal?.community;
  const tiles = [
    m.rating != null && { k: 'TMDb', v: m.rating.toFixed(1), s: x?.votes ? t('movie.votes', { count: x.votes }) : null },
    x?.omdb?.imdbRating && { k: 'IMDb', v: x.omdb.imdbRating, s: x.omdb.imdbVotes ? t('movie.votesText', { votes: x.omdb.imdbVotes }) : null },
    x?.omdb?.rottenTomatoes && { k: 'Rotten Tomatoes', v: x.omdb.rottenTomatoes, s: t('movie.critics') },
    x?.omdb?.metacritic && { k: 'Metacritic', v: x.omdb.metacritic.replace('/100', ''), s: t('movie.critics') },
    c?.average != null && { k: 'Gloam', v: c.average.toFixed(1), s: t('movie.viewers', { count: c.count }) },
  ].filter(Boolean) as { k: string; v: string; s: string | null }[];
  if (!tiles.length) return null;
  return (
    <ul aria-label={t('movie.scores')} className="grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-px overflow-hidden rounded-2xl bg-line ring-1 ring-line">
      {tiles.map((s) => (
        <li key={s.k} className="flex flex-col bg-dusk px-5 py-4">
          <span className="text-sm text-haze">{s.k}</span>
          <span className="mt-1 font-mono text-3xl tabular text-paper">{s.v}</span>
          {s.s && <span className="mt-0.5 text-[0.8125rem] text-haze">{s.s}</span>}
        </li>
      ))}
    </ul>
  );
}

export function About({ m, x }: { m: MovieDetails; x: MovieExtras | null }) {
  const { t } = useTranslation();
  const wiki = x?.wiki.find((w) => w.lang === lang()) ?? x?.wiki[0];
  if (!m.summary && !wiki && !x?.tagline) return null;
  return (
    <section id="about" aria-labelledby="about-title" className="scroll-mt-24">
      <h2 id="about-title" className="mb-5 text-2xl sm:text-3xl">{t('movie.about')}</h2>
      {x?.tagline && <p className="mb-4 text-lg text-paper">{x.tagline}</p>}
      {m.summary && (
        <ReadMore>
          <p className="max-w-[68ch] text-[1.0625rem] leading-[1.75] text-paper/85">{m.summary}</p>
        </ReadMore>
      )}
      {wiki && wiki.extract !== m.summary && (
        <figure className="mt-8 max-w-[68ch] border-l-2 border-lamp/60 pl-5">
          <ReadMore lines={5}>
            <p className="leading-[1.75] text-paper/80">{wiki.extract}</p>
          </ReadMore>
          <figcaption className="mt-2 text-sm text-haze">
            <a href={wiki.url} target="_blank" rel="noreferrer" className="draw-line inline-flex min-h-11 items-center gap-1.5">
              {t('movie.fromWikipedia')} <ExternalLink aria-hidden="true" className="size-3.5" />
            </a>
          </figcaption>
        </figure>
      )}
    </section>
  );
}

function Logos({ title, list }: { title: string; list: Provider[] }) {
  if (!list.length) return null;
  return (
    <div>
      <h3 className="mb-3 text-sm text-haze">{title}</h3>
      <ul className="flex flex-wrap gap-2">
        {list.map((p) => (
          <li key={p.name} className="flex items-center gap-2 rounded-xl bg-paper/6 py-1.5 pl-1.5 pr-3 ring-1 ring-line">
            {p.logoUrl ? <img src={p.logoUrl} alt="" width={28} height={28} loading="lazy" className="size-7 rounded-lg" /> : <span className="size-7 rounded-lg bg-paper/10" />}
            <span className="text-sm">{p.name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function WhereToWatch({ m, x }: { m: MovieDetails; x: MovieExtras | null }) {
  const { t } = useTranslation();
  const p = x?.providers;
  if (!p || (!p.stream.length && !p.free.length && !p.rent.length && !p.buy.length)) return null;
  return (
    <section aria-labelledby="watch-title">
      <h2 id="watch-title" className="text-2xl sm:text-3xl">{t('movie.whereToWatch')}</h2>
      <p className="mb-5 mt-1 text-sm text-haze">{t('movie.offersIn', { region: region(p.region) })}{m.playable ? ` ${t('movie.alsoHere')}` : ''}</p>
      <div className="flex flex-col gap-5">
        <Logos title={t('movie.stream')} list={p.stream} />
        <Logos title={t('movie.freeWithAds')} list={p.free} />
        <Logos title={t('movie.rent')} list={p.rent} />
        <Logos title={t('movie.buy')} list={p.buy} />
      </div>
      {p.link && (
        <a href={p.link} target="_blank" rel="noreferrer" className="draw-line mt-4 inline-flex min-h-11 items-center gap-1.5 text-sm text-haze">
          {t('movie.offersSource')} <ExternalLink aria-hidden="true" className="size-3.5" />
        </a>
      )}
    </section>
  );
}

export function Gallery({ x, title }: { x: MovieExtras | null; title: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<number | null>(null);
  const stills = x?.gallery ?? [];
  if (!stills.length) return null;
  const step = (d: 1 | -1) => setOpen((i) => (i === null ? i : (i + d + stills.length) % stills.length));
  return (
    <>
      <Scroller id="gallery" title={t('movie.stills')}>
        {stills.map((g, i) => (
          <li key={g} className="shrink-0 snap-start">
            <button type="button" onClick={() => setOpen(i)} aria-label={t('movie.stillOf', { n: i + 1, title })} className="zoom-frame block overflow-hidden rounded-xl">
              <img src={g} alt="" loading="lazy" decoding="async" width={480} height={270} className="aspect-video w-[19rem] object-cover sm:w-[24rem]" />
            </button>
          </li>
        ))}
      </Scroller>
      {open !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('movie.stills')}
          onClick={() => setOpen(null)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOpen(null);
            if (e.key === 'ArrowRight') step(1);
            if (e.key === 'ArrowLeft') step(-1);
          }}
          className="fixed inset-0 z-50 grid animate-[page-in_.2s_ease-out] place-items-center bg-black/90 p-4"
        >
          <img src={stills[open]} alt={t('movie.stillOf', { n: open + 1, title })} className="max-h-full max-w-full rounded-xl" onClick={(e) => e.stopPropagation()} />
          <p className="absolute bottom-5 left-1/2 -translate-x-1/2 font-mono text-sm text-haze">{open + 1} / {stills.length}</p>
          {stills.length > 1 && (
            <>
              <button type="button" onClick={(e) => { e.stopPropagation(); step(-1); }} aria-label={t('library.scrollBack')} className="absolute left-3 top-1/2 grid size-12 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-paper hover:bg-black/70">
                <ChevronLeft aria-hidden="true" className="size-6" />
              </button>
              <button type="button" onClick={(e) => { e.stopPropagation(); step(1); }} aria-label={t('library.scrollOn')} className="absolute right-3 top-1/2 grid size-12 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-paper hover:bg-black/70">
                <ChevronRight aria-hidden="true" className="size-6" />
              </button>
            </>
          )}
          <button type="button" autoFocus onClick={() => setOpen(null)} className="btn btn-soft absolute right-4 top-4">{t('player.done')}</button>
        </div>
      )}
    </>
  );
}

export function Videos({ x, onPlay }: { x: MovieExtras | null; onPlay: (key: string) => void }) {
  const { t } = useTranslation();
  const list = x?.videos ?? [];
  if (list.length < 2) return null;
  return (
    <Scroller id="videos" title={t('movie.videos')}>
        {list.map((v) => (
          <li key={v.key} className="w-64 shrink-0 snap-start">
            <button type="button" onClick={() => onPlay(v.key)} className="lift group block w-full text-left">
              <span className="zoom-frame relative block overflow-hidden rounded-xl">
                <img src={`https://i.ytimg.com/vi/${v.key}/mqdefault.jpg`} alt="" loading="lazy" width={320} height={180} className="aspect-video w-full object-cover" />
                <span className="absolute inset-0 grid place-items-center bg-black/25">
                  <span className="grid size-11 place-items-center rounded-full bg-paper/90 text-night"><Play aria-hidden="true" className="size-5 fill-night" /></span>
                </span>
              </span>
              <span className="mt-2 line-clamp-2 block text-sm">{v.name}</span>
              <span className="text-[0.8125rem] text-haze">{v.type}</span>
            </button>
          </li>
        ))}
    </Scroller>
  );
}

export function Reviews({ x }: { x: MovieExtras | null }) {
  const { t } = useTranslation();
  if (!x?.reviews.length) return null;
  return (
    <section aria-labelledby="reviews-title">
      <h2 id="reviews-title" className="mb-5 text-2xl sm:text-3xl">{t('movie.reviews')}</h2>
      <ul className="grid gap-4 md:grid-cols-2">
        {x.reviews.map((r) => (
          <li key={r.author} className="rounded-2xl bg-dusk p-5 ring-1 ring-line">
            <p className="flex items-baseline justify-between gap-3">
              <span>{r.author}</span>
              {r.rating != null && <span className="font-mono text-sm text-lamp">{r.rating}/10</span>}
            </p>
            <ReadMore lines={5}>
              <p className="mt-3 text-[0.9375rem] leading-relaxed text-paper/80">{r.excerpt}</p>
            </ReadMore>
            {r.url && <a href={r.url} target="_blank" rel="noreferrer" className="draw-line inline-flex min-h-11 items-center gap-1.5 text-sm text-haze">{t('movie.fullReview')} <ExternalLink aria-hidden="true" className="size-3.5" /></a>}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function MoreLikeThis({ x }: { x: MovieExtras | null }) {
  const { t } = useTranslation();
  if (!x?.related.length) return null;
  return <Row id="related" title={t('movie.moreLikeThis')} items={x.related} />;
}

/** The side column: every plain fact, then keywords, companies and links out. */
export function Facts({ m, x, extraFacts }: { m: MovieDetails; x: MovieExtras | null; extraFacts: { k: string; v: ReactNode }[] }) {
  const { t } = useTranslation();
  const o = x?.omdb;
  const facts = [
    ...extraFacts,
    x?.originalTitle && { k: t('movie.originalTitle'), v: x.originalTitle },
    (x?.certification || o?.rated) && { k: t('movie.certificate'), v: x?.certification ?? o?.rated },
    o?.writers && { k: t('movie.writers'), v: o.writers },
    x?.countries.length && { k: t('movie.countries'), v: x.countries.map(region).join(', ') },
    x?.languages.length && { k: t('movie.spoken'), v: x.languages.join(', ') },
    x?.budget && { k: t('movie.budget'), v: money(x.budget) },
    (x?.revenue || o?.boxOffice) && { k: t('movie.boxOffice'), v: x?.revenue ? money(x.revenue) : o!.boxOffice },
    o?.awards && { k: t('movie.awards'), v: o.awards },
    x?.collection && { k: t('movie.collection'), v: x.collection.name },
    x?.status && x.status !== 'Released' && { k: t('movie.status'), v: x.status },
  ].filter(Boolean) as { k: string; v: ReactNode }[];
  const links = [
    (x?.externalIds.imdb ?? m.imdbId) && { k: 'IMDb', href: `https://www.imdb.com/title/${x?.externalIds.imdb ?? m.imdbId}/` },
    x?.wiki[0] && { k: 'Wikipedia', href: x.wiki[0].url },
    x?.homepage && { k: t('movie.homepage'), href: x.homepage },
    x?.externalIds.instagram && { k: 'Instagram', href: `https://www.instagram.com/${x.externalIds.instagram}/` },
  ].filter(Boolean) as { k: string; href: string }[];
  return (
    <aside className="flex flex-col gap-10 lg:col-span-4">
      {facts.length > 0 && (
        <dl className="flex flex-col gap-5 border-l border-line pl-6 text-[0.9375rem]">
          {facts.map((f) => (
            <div key={f.k}>
              <dt className="text-sm text-haze">{f.k}</dt>
              <dd className="mt-0.5">{f.v}</dd>
            </div>
          ))}
        </dl>
      )}
      {x?.collection?.posterUrl && (
        <div className="flex items-center gap-4 rounded-2xl bg-dusk p-3 ring-1 ring-line">
          <Cover url={x.collection.posterUrl} title={x.collection.name} className="aspect-[2/3] w-16 rounded-lg" />
          <p className="text-sm"><span className="block text-haze">{t('movie.partOf')}</span>{x.collection.name}</p>
        </div>
      )}
      {!!x?.keywords.length && (
        <div>
          <h2 className="mb-3 text-sm text-haze">{t('movie.keywords')}</h2>
          <ul className="flex flex-wrap gap-2">
            {x.keywords.map((k) => (
              <li key={k} className="rounded-full bg-paper/6 px-3 py-1 text-[0.8125rem] text-paper/85 ring-1 ring-line">{k}</li>
            ))}
          </ul>
        </div>
      )}
      {!!x?.companies.length && (
        <div>
          <h2 className="mb-3 text-sm text-haze">{t('movie.companies')}</h2>
          <ul className="flex flex-col gap-2">
            {x.companies.map((c) => (
              <li key={c.name} className="flex items-center gap-3 text-[0.9375rem]">
                <span className="grid h-8 w-14 shrink-0 place-items-center rounded-md bg-paper/90 p-1">
                  {c.logoUrl ? <img src={c.logoUrl} alt="" loading="lazy" className="max-h-full max-w-full object-contain" /> : <span className="text-[10px] text-night">{c.name.slice(0, 2)}</span>}
                </span>
                {c.name}
              </li>
            ))}
          </ul>
        </div>
      )}
      {links.length > 0 && (
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
          {links.map((l) => (
            <li key={l.k}>
              <a href={l.href} target="_blank" rel="noreferrer" className="draw-line inline-flex min-h-11 items-center gap-1.5 text-haze hover:text-paper">
                {l.k} <ExternalLink aria-hidden="true" className="size-3.5" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
