import { useQuery } from '@tanstack/react-query';
import { Bell, Clapperboard, Link2, Pause, Play, Sparkles, Ticket, Tv } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate } from 'react-router';
import hall from '../assets/cinema-hall.webp';
import { useMe } from '../auth/useAuth';
import { SeatMap } from '../components/cinema/SeatMap';
import { HALL, type SeatInfo } from '../components/cinema/seats';
import { Wordmark } from '../components/Logo';
import { GLBoundary, hasWebGL } from '../components/cinema/GLBoundary';

const Hall3D = lazy(() => import('../components/cinema/Hall3D'));

/* the demo hall on the landing page: four friends already seated */
const DEMO_SEATS: SeatInfo[] = Array.from({ length: HALL.rows * HALL.cols }, (_, i) => {
  const row = Math.floor(i / HALL.cols);
  const col = i % HALL.cols;
  const friends = ['4-6', '4-4', '3-2', '5-7'];
  const state = row === 6 && col === 5 ? 'mine' : friends.includes(`${row}-${col}`) ? 'taken' : 'free';
  return { row, col, state };
});
const HERO_SEAT = { row: 6, col: 5 };
const DEMO_NAMES = new Map([['4-6', 'Sami'], ['4-4', 'Lina'], ['3-2', 'Yuki'], ['5-7', 'Noor']]);

/** The landing page for visitors: what Gloam is, how a screening works, and the way in. */
export function HomePage() {
  const me = useMe();
  if (me.data) return <Navigate to="/library" replace />;
  return (
    <>
      <Hero />
      <Chapters />
      <Features />
      <Closing />
    </>
  );
}

/* ---------- hero: the words on the left, the live theatre on the right ---------- */

function Hero() {
  const { t } = useTranslation();
  const stats = useQuery({ queryKey: ['stats'], queryFn: () => fetch('/api/stats').then((r) => (r.ok ? r.json() : null)) as Promise<{ nowPlaying: number; upcoming: number; free: number } | null> });
  return (
    <section data-enter className="relative -mt-[4.5rem] flex min-h-[100svh] items-stretch pb-8 pt-[6.5rem] lg:h-[100svh] lg:pb-16 lg:pt-[7.5rem]">
      <div className="wrap grid gap-8 lg:grid-cols-12 lg:gap-6">
        <div className="flex flex-col lg:col-span-5">
          <h1 className="animate-[rise_.8s_.1s_var(--ease-out-soft)_both] text-[2.5rem] leading-[1.02] sm:text-6xl lg:text-[4rem]">{t('home.title')}</h1>
          <p className="mt-6 max-w-[44ch] animate-[rise_.8s_.25s_var(--ease-out-soft)_both] text-lg leading-relaxed text-paper/80 sm:text-xl">{t('home.subtitle')}</p>
          <div className="mt-9 flex animate-[rise_.8s_.4s_var(--ease-out-soft)_both] flex-col gap-3 sm:flex-row">
            <Link to="/register" className="btn btn-lamp h-12 px-7 text-base">{t('home.cta')}</Link>
            <Link to="/login" className="btn btn-soft h-12 px-7 text-base">{t('nav.login')}</Link>
          </div>
          {stats.data && (
            <p className="mt-6 animate-[rise_.8s_.55s_var(--ease-out-soft)_both] text-sm text-haze">
              {t('home.proof', { now: stats.data.nowPlaying, soon: stats.data.upcoming, free: stats.data.free })}
            </p>
          )}
        </div>
        <TheatreFrame />
      </div>
    </section>
  );
}

/** A lit frame holding the 3D theatre: the photograph first, the live hall once it has loaded. */
function TheatreFrame() {
  const { t } = useTranslation();
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (!window.matchMedia('(min-width: 768px) and (prefers-reduced-motion: no-preference)').matches) return;
    if (!hasWebGL()) return;
    const id = window.setTimeout(() => setLive(true), 900);
    return () => window.clearTimeout(id);
  }, []);
  return (
    <div className="relative min-h-[11rem] flex-1 animate-[lamp-on_1.4s_.2s_var(--ease-out-soft)_both] overflow-hidden rounded-3xl bg-[radial-gradient(90%_70%_at_50%_0%,#4a3324,#1f1812_70%)] ring-1 ring-line lg:col-span-7 lg:col-start-6 lg:min-h-0">
      <img src={hall} alt="" className="absolute inset-0 size-full object-cover" />
      {live && (
        <div className="absolute inset-0 animate-[page-in_1s_ease-out]">
          <GLBoundary fallback={null}>
            <Suspense fallback={null}>
              <Hall3D video={null} seats={DEMO_SEATS} viewer={HERO_SEAT} names={DEMO_NAMES} poster={hall} idle />
            </Suspense>
          </GLBoundary>
        </div>
      )}
      <RoomCard />
      {live && <p className="pointer-events-none absolute right-4 top-4 rounded-full bg-black/45 px-3 py-1 text-xs text-paper/80 backdrop-blur">{t('player.drag')}</p>}
    </div>
  );
}

/** The one small card over the frame: a room filling up, step by step, then holding. */
function RoomCard() {
  const { t } = useTranslation();
  const [step, setStep] = useState(3);
  const [playing, setPlaying] = useState(true);
  useEffect(() => {
    if (!playing || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // finished first, hold, then the three steps arrive 0.7 s apart, and hold again
    const seq = [0, 1, 2, 3];
    let i = 0;
    const tick = () => {
      i = (i + 1) % (seq.length + 2);
      setStep(i < seq.length ? seq[i]! : 3);
    };
    const id = window.setInterval(tick, 700);
    return () => window.clearInterval(id);
  }, [playing]);
  const lines = [t('home.card.1'), t('home.card.2'), t('home.card.3')];
  return (
    <div className="absolute bottom-5 left-5 hidden w-[19rem] rounded-2xl bg-night/90 p-4 shadow-2xl shadow-black/60 ring-1 ring-line backdrop-blur md:block" onMouseEnter={() => setStep(0)}>
      <div className="flex items-center gap-3">
        <span className="grid size-9 place-items-center rounded-xl bg-lamp text-night"><Ticket aria-hidden="true" className="size-4" /></span>
        <div className="min-w-0">
          <p className="truncate text-sm text-paper">{t('home.card.title')}</p>
          <p className="font-mono text-xs text-haze">{t('home.card.time')}</p>
        </div>
      </div>
      <ol className="mt-3 flex flex-col gap-1.5">
        {lines.map((l, i) => (
          <li key={l} className={`flex items-center gap-2 text-[13px] transition-all duration-300 ${i < step ? 'translate-y-0 opacity-100' : 'translate-y-1 opacity-0'}`}>
            <span aria-hidden="true" className="size-1.5 rounded-full bg-mint" />
            {l}
          </li>
        ))}
      </ol>
      <button type="button" onClick={() => setPlaying(!playing)} aria-label={playing ? t('player.pause') : t('player.play')}
        className="absolute bottom-2 right-2 grid size-8 place-items-center rounded-full text-haze hover:bg-paper/8 hover:text-paper">
        {playing ? <Pause aria-hidden="true" className="size-3.5" /> : <Play aria-hidden="true" className="size-3.5" />}
      </button>
    </div>
  );
}

/* ---------- how a screening works: one pinned section, three steps ---------- */

function Chapters() {
  const { t } = useTranslation();
  const box = useRef<HTMLElement>(null);
  const [step, setStep] = useState(0);
  useEffect(() => {
    const onScroll = () => {
      const el = box.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const k = Math.min(0.999, Math.max(0, -r.top / Math.max(1, r.height - window.innerHeight)));
      setStep(Math.floor(k * 3));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const steps = [
    { icon: Clapperboard, title: t('home.steps.1.title'), text: t('home.steps.1.text'), art: <StepFilm /> },
    { icon: Link2, title: t('home.steps.2.title'), text: t('home.steps.2.text'), art: <StepInvite /> },
    { icon: Tv, title: t('home.steps.3.title'), text: t('home.steps.3.text'), art: <StepSeats /> },
  ];
  return (
    <section ref={box} data-moment="pinned-chapters" aria-labelledby="how" className="relative bg-dusk lg:h-[300svh]">
      <div className="wrap py-24 lg:sticky lg:top-0 lg:flex lg:h-[100svh] lg:flex-col lg:py-0 lg:pt-[7.5rem]">
        <h2 id="how" className="text-4xl sm:text-5xl">{t('home.howTitle')}</h2>
        <div className="mt-10 grid gap-10 lg:flex-1 lg:grid-cols-12 lg:gap-6 lg:pb-16">
          <ol className="flex min-w-0 flex-col gap-12 lg:col-span-5 lg:gap-3">
            {steps.map((s, i) => (
              <li key={s.title} className={`min-w-0 rounded-2xl transition-colors duration-500 lg:p-5 ${i === step ? 'lg:bg-night lg:ring-1 lg:ring-line' : 'lg:opacity-55'}`}>
                <p className="flex items-center gap-3 text-xl">
                  <span className="font-mono text-sm text-lamp">{i + 1}</span>
                  {s.title}
                </p>
                <p className="mt-2 max-w-[42ch] text-haze">{s.text}</p>
                <div className="mt-5 lg:hidden">{s.art}</div>
              </li>
            ))}
          </ol>
          <div className="relative hidden overflow-hidden rounded-3xl bg-[radial-gradient(90%_70%_at_50%_0%,#4a3324,#15100c_75%)] ring-1 ring-line lg:col-span-7 lg:col-start-6 lg:block">
            {steps.map((s, i) => (
              <div key={s.title} aria-hidden={i !== step} className={`absolute inset-0 grid place-items-center p-10 transition-opacity duration-500 ${i === step ? 'opacity-100' : 'opacity-0'}`}>
                {s.art}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function StepFilm() {
  const { t } = useTranslation();
  return (
    <div className="w-full max-w-md overflow-hidden rounded-2xl bg-night ring-1 ring-line">
      <div className="relative aspect-video">
        <img src={hall} alt="" className="size-full object-cover" />
        <span className="absolute left-3 top-3 rounded-md bg-lamp px-1.5 py-0.5 text-[11px] text-night">{t('library.fullFilm')}</span>
      </div>
      <div className="flex items-center justify-between gap-3 p-4">
        <div>
          <p className="text-lg">{t('home.demoFilm')}</p>
          <p className="font-mono text-xs text-haze">1h 52m</p>
        </div>
        <span className="btn btn-sm btn-lamp"><Ticket aria-hidden="true" className="size-4" />{t('movie.hostRoom')}</span>
      </div>
    </div>
  );
}

function StepInvite() {
  const { t } = useTranslation();
  return (
    <div className="w-full max-w-md rounded-2xl bg-night p-5 ring-1 ring-line">
      <p className="text-lg">{t('home.card.title')}</p>
      <p className="mt-1 text-sm text-haze">{t('home.inviteHelp')}</p>
      <div className="mt-4 flex items-center gap-2 rounded-xl bg-paper/6 p-2 pl-3 ring-1 ring-line">
        <span className="min-w-0 flex-1 truncate font-mono text-sm text-paper/80">gloam.app/join/7fk2-q9xd</span>
        <span className="btn btn-sm btn-lamp shrink-0"><Link2 aria-hidden="true" className="size-4" /><span className="hidden sm:inline">{t('rooms.copyInvite')}</span></span>
      </div>
      <ul className="mt-4 flex -space-x-2">
        {['S', 'L', 'Y', 'N'].map((n, i) => (
          <li key={n} className="grid size-9 place-items-center rounded-full text-sm text-night ring-2 ring-night" style={{ background: `hsl(${16 + i * 10} 55% ${76 - i * 7}%)` }}>{n}</li>
        ))}
      </ul>
    </div>
  );
}

function StepSeats() {
  return (
    <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-night p-3 ring-1 ring-line sm:p-5">
      <SeatMap seats={DEMO_SEATS} />
    </div>
  );
}

/* ---------- what else is in the building ---------- */

function Features() {
  const { t } = useTranslation();
  const items: { icon: typeof Sparkles; key: string; art: ReactNode }[] = [
    { icon: Sparkles, key: 'tonight', art: <Bar w="w-3/4" /> },
    { icon: Clapperboard, key: 'moods', art: <Chips /> },
    { icon: Play, key: 'previews', art: <Bar w="w-1/2" /> },
    { icon: Bell, key: 'soon', art: <Bar w="w-2/3" /> },
    { icon: Ticket, key: 'stubs', art: <Bar w="w-1/3" /> },
    { icon: Tv, key: 'reactions', art: <span className="text-2xl" aria-hidden="true">😂 👏 😱</span> },
  ];
  return (
    <section aria-labelledby="features" className="py-24 lg:flex lg:min-h-[100svh] lg:flex-col lg:py-0 lg:pt-[7.5rem]">
      <div className="wrap">
        <h2 id="features" className="text-4xl sm:text-5xl">{t('home.featuresTitle')}</h2>
        <p className="mt-4 max-w-[52ch] text-haze">{t('home.featuresLead')}</p>
        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map(({ icon: Icon, key, art }) => (
            <li key={key} className="flex min-h-48 flex-col rounded-2xl bg-dusk p-6 ring-1 ring-line">
              <span className="grid size-10 place-items-center rounded-xl bg-lamp/15 text-lamp"><Icon aria-hidden="true" className="size-5" /></span>
              <h3 className="mt-5 font-sans text-xl tracking-tight">{t(`home.features.${key}.title`)}</h3>
              <p className="mt-2 text-[0.9375rem] leading-relaxed text-haze">{t(`home.features.${key}.text`)}</p>
              <div className="mt-auto pt-5">{art}</div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const Bar = ({ w }: { w: string }) => (
  <span aria-hidden="true" className="block h-1.5 overflow-hidden rounded-full bg-paper/8">
    <span className={`block h-full rounded-full bg-lamp ${w}`} />
  </span>
);
const Chips = () => (
  <span aria-hidden="true" className="flex gap-1.5">
    {['#d9a95b', '#8e2a2c', '#5f86a8'].map((c) => <span key={c} className="h-6 w-14 rounded-full" style={{ background: `${c}66` }} />)}
  </span>
);

/* ---------- the close and the footer, one screen ---------- */

function Closing() {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="close" className="flex min-h-[100svh] flex-col bg-dusk pt-[7.5rem]">
      <div className="wrap flex flex-1 flex-col">
        <div className="max-w-3xl">
          <h2 id="close" className="text-4xl sm:text-5xl">{t('home.closeTitle')}</h2>
          <p className="mt-6 max-w-[48ch] text-lg text-haze">{t('home.closeText')}</p>
          <Link to="/register" className="btn btn-lamp mt-9 h-12 px-7 text-base">{t('home.cta')}</Link>
        </div>
        <footer className="mt-auto flex flex-col gap-6 border-t border-line py-10 sm:flex-row sm:items-center sm:justify-between">
          <Wordmark />
          <nav aria-label={t('home.footerNav')} className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-haze">
            <Link to="/login" className="draw-line">{t('nav.login')}</Link>
            <Link to="/register" className="draw-line">{t('auth.register')}</Link>
          </nav>
          <p className="text-sm text-haze">{t('footer.rights', { year: new Date().getFullYear() })} · {t('home.tmdb')}</p>
        </footer>
      </div>
    </section>
  );
}
