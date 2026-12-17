import { useQuery } from '@tanstack/react-query';
import { Ticket } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { api } from '../../lib/api';
import type { Stub } from '../../lib/types';

/** Every film you watched becomes a ticket stub: the film, the day, your seat, the room. */
export function StubsPage() {
  const { t, i18n } = useTranslation();
  const stubs = useQuery({ queryKey: ['stubs'], queryFn: () => api<{ stubs: Stub[] }>('/me/stubs') });
  const items = stubs.data?.stubs ?? [];
  return (
    <div className="wrap pb-12 pt-10">
      <h1 className="text-5xl sm:text-6xl">{t('stubs.title')}</h1>
      <p className="mt-4 max-w-[52ch] text-haze">{t('stubs.lead', { count: items.length })}</p>
      {stubs.isSuccess && items.length === 0 && (
        <div className="mt-10 flex max-w-lg flex-col items-start gap-4 rounded-2xl bg-dusk p-8 ring-1 ring-line">
          <Ticket aria-hidden="true" className="size-8 text-lamp" />
          <p className="text-lg">{t('stubs.empty')}</p>
          <Link to="/library?playable=1" className="btn btn-lamp">{t('stubs.find')}</Link>
        </div>
      )}
      <ul className="mt-10 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((s, i) => (
          <li key={s.movie.id}>
            <Link
              to={`/movies/${s.movie.id}`}
              viewTransition
              className="lift group relative flex overflow-hidden rounded-2xl bg-[#efe4d2] text-night shadow-lg shadow-black/40"
              style={{ rotate: `${(i % 3) - 1}deg` }}
            >
              <div className="relative w-24 shrink-0 overflow-hidden">
                {s.movie.coverUrl && <img src={s.movie.coverUrl} alt="" className="absolute inset-0 size-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />}
              </div>
              {/* the perforation between the stub and the ticket */}
              <span aria-hidden="true" className="w-0 border-l-2 border-dashed border-night/25" />
              <div className="min-w-0 flex-1 p-4">
                <p className="font-mono text-[11px] text-night/60">{t('stubs.admit')}</p>
                <p className="mt-1 line-clamp-2 text-xl leading-tight tracking-tight">{s.movie.title}</p>
                <dl className="mt-3 grid grid-cols-3 gap-2 font-mono text-[12px]">
                  <div>
                    <dt className="text-night/55">{t('stubs.date')}</dt>
                    <dd>{new Date(s.watchedAt).toLocaleDateString(i18n.language, { day: '2-digit', month: 'short', year: '2-digit' })}</dd>
                  </div>
                  <div>
                    <dt className="text-night/55">{t('stubs.seat')}</dt>
                    <dd>{s.seat ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-night/55">{t('stubs.no')}</dt>
                    <dd>{String(items.length - i).padStart(3, '0')}</dd>
                  </div>
                </dl>
                {s.room && <p className="mt-2 truncate text-[12px] text-night/70">{t('stubs.with', { room: s.room })}</p>}
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
