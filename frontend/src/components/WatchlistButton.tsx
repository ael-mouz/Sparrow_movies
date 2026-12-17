import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bell, BellRing, Bookmark, BookmarkCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';
import type { MovieDetails } from '../lib/types';

/** Adds a film to the viewer's list, or (for one not out yet) asks to be reminded when it is. */
export function WatchlistButton({ movieId, inList, remind = false, upcoming = false, className = 'btn btn-soft' }: {
  movieId: string;
  inList: boolean;
  remind?: boolean;
  upcoming?: boolean;
  className?: string;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const change = useMutation({
    mutationFn: (next: { on: boolean; remind: boolean }) =>
      api(`/movies/${movieId}/watchlist`, next.on ? { method: 'PUT', body: JSON.stringify({ remind: next.remind }) } : { method: 'DELETE' }),
    onMutate: (next) => {
      qc.setQueryData<MovieDetails>(['movie', movieId], (m) =>
        m?.personal ? { ...m, personal: { ...m.personal, inWatchlist: next.on, remind: next.on && next.remind } } : m,
      );
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['movie', movieId] });
      void qc.invalidateQueries({ queryKey: ['watchlist'] });
    },
  });
  if (upcoming) {
    const on = inList && remind;
    const Icon = on ? BellRing : Bell;
    return (
      <button type="button" aria-pressed={on} onClick={() => change.mutate({ on: !on, remind: !on })} className={className}>
        <Icon aria-hidden="true" className="size-4" /> {on ? t('watchlist.reminding') : t('watchlist.remind')}
      </button>
    );
  }
  const Icon = inList ? BookmarkCheck : Bookmark;
  return (
    <button type="button" aria-pressed={inList} onClick={() => change.mutate({ on: !inList, remind: false })} className={className}>
      <Icon aria-hidden="true" className={`size-4 ${inList ? 'text-lamp' : ''}`} /> {inList ? t('watchlist.inList') : t('watchlist.add')}
    </button>
  );
}
