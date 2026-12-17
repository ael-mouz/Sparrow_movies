import { useQuery } from '@tanstack/react-query';
import { CalendarDays, Clapperboard, Film, Search, Ticket, Tv, User, Bookmark, BarChart3 } from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { api } from '../lib/api';
import type { MovieCard, Room } from '../lib/types';
import { Cover } from './Poster';

type Item = { id: string; label: string; hint?: string; to: string; icon?: typeof Film; cover?: string | null };

/** Opens with Ctrl+K / Cmd+K or the search button anywhere: films, rooms and pages in one list. */
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const term = useDeferredValue(q.trim());

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      input.current?.focus();
    } else if (!open && d.open) d.close();
  }, [open]);

  const films = useQuery({
    queryKey: ['palette', term],
    // local catalog only: answers in a few milliseconds, typos included
    queryFn: () => api<{ items: (MovieCard & { people?: string[] })[] }>(`/library/suggest?q=${encodeURIComponent(term)}`),
    enabled: open && term.length >= 1,
    placeholderData: (prev) => prev,
    staleTime: 60_000,
  });
  const rooms = useQuery({ queryKey: ['rooms'], queryFn: () => api<{ rooms: Room[] }>('/rooms'), enabled: open });

  const items = useMemo<Item[]>(() => {
    const pages: Item[] = [
      { id: 'p-browse', label: t('nav.library'), to: '/library', icon: Clapperboard },
      { id: 'p-soon', label: t('nav.soon'), to: '/coming-soon', icon: CalendarDays },
      { id: 'p-list', label: t('nav.watchlist'), to: '/watchlist', icon: Bookmark },
      { id: 'p-rooms', label: t('nav.rooms'), to: '/rooms', icon: Tv },
      { id: 'p-stubs', label: t('nav.stubs'), to: '/profile/stubs', icon: Ticket },
      { id: 'p-year', label: t('nav.year'), to: '/profile/year', icon: BarChart3 },
      { id: 'p-profile', label: t('nav.profile'), to: '/profile', icon: User },
    ];
    const needle = term.toLowerCase();
    const match = (s: string) => !needle || s.toLowerCase().includes(needle);
    return [
      ...(films.data?.items ?? []).slice(0, 8).map((m) => ({ id: m.id, label: m.title, hint: [m.year, m.people?.[0]].filter(Boolean).join(', '), to: `/movies/${m.id}`, cover: m.coverUrl })),
      ...(term ? [{ id: 'all-results', label: t('palette.allResults', { q: term }), to: `/library?q=${encodeURIComponent(term)}`, icon: Search }] : []),
      ...(rooms.data?.rooms ?? []).filter((r) => match(r.name) || match(r.movie.title)).slice(0, 4).map((r) => ({ id: r.id, label: r.name, hint: r.movie.title, to: `/rooms/${r.id}`, icon: Tv })),
      ...pages.filter((p) => match(p.label)),
    ];
  }, [films.data, rooms.data, term, t]);

  const go = (item: Item | undefined) => {
    if (!item) return;
    onClose();
    setQ('');
    void navigate(item.to, { viewTransition: true });
  };

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && onClose()}
      aria-label={t('palette.label')}
      className="mx-auto mt-[12vh] w-[min(40rem,calc(100vw-1.5rem))] animate-[rise_.2s_var(--ease-out-soft)] overflow-hidden rounded-2xl bg-dusk p-0 text-paper shadow-2xl shadow-black/60 ring-1 ring-line backdrop:bg-black/60 backdrop:backdrop-blur-sm"
    >
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Search aria-hidden="true" className="size-5 shrink-0 text-haze" />
        <label htmlFor="palette-q" className="sr-only">{t('palette.label')}</label>
        <input
          ref={input}
          id="palette-q"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, items.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
            if (e.key === 'Enter') {
              e.preventDefault();
              if (items[active]) go(items[active]);
              else if (term) go({ id: 'q', label: term, to: `/library?q=${encodeURIComponent(term)}` });
            }
          }}
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={items[active] ? `pal-${items[active].id}` : undefined}
          placeholder={t('palette.placeholder')}
          autoComplete="off"
          className="h-14 w-full bg-transparent text-base outline-none placeholder:text-haze focus:outline-none focus-visible:outline-none"
        />
        <kbd className="hidden rounded-md bg-paper/8 px-1.5 py-0.5 font-mono text-xs text-haze sm:block">Esc</kbd>
      </div>
      <ul id="palette-list" role="listbox" className="max-h-[min(60vh,28rem)] overflow-y-auto p-2">
        {items.length === 0 && <li className="px-3 py-6 text-center text-sm text-haze">{films.isFetching ? t('palette.searching') : t('palette.empty')}</li>}
        {items.map((it, i) => {
          const Icon = it.icon;
          return (
            <li
              key={it.id}
              id={`pal-${it.id}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onClick={() => go(it)}
              className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 py-2 ${i === active ? 'bg-paper/8' : ''}`}
            >
              {Icon ? (
                <span className="grid size-9 place-items-center rounded-lg bg-paper/6 text-haze"><Icon aria-hidden="true" className="size-4" /></span>
              ) : (
                <Cover url={it.cover ?? null} title="" className="h-12 w-8 shrink-0 rounded-md" />
              )}
              <span className="min-w-0 flex-1 truncate">{it.label}</span>
              {it.hint && <span className="shrink-0 font-mono text-xs text-haze">{it.hint}</span>}
            </li>
          );
        })}
      </ul>
    </dialog>
  );
}

/** Ctrl+K / Cmd+K / "/" open the palette. */
export function usePaletteShortcut(setOpen: (v: boolean) => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
      if ((e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setOpen]);
}
