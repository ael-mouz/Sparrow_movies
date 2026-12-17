import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';
import type { MovieDetails, Personal } from '../lib/types';

/** Your own one-to-five stars for a film; a second tap on the same star takes it back. */
export function Stars({ movieId, value }: { movieId: string; value: number | null }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [hover, setHover] = useState<number | null>(null);
  const rate = useMutation({
    mutationFn: (stars: number | null) => api<Personal['community']>(`/movies/${movieId}/rating`, { method: 'PUT', body: JSON.stringify({ stars }) }),
    onMutate: (stars) =>
      qc.setQueryData<MovieDetails>(['movie', movieId], (m) => (m?.personal ? { ...m, personal: { ...m.personal, myRating: stars } } : m)),
    onSuccess: (community) =>
      qc.setQueryData<MovieDetails>(['movie', movieId], (m) => (m?.personal ? { ...m, personal: { ...m.personal, community } } : m)),
  });
  const shown = hover ?? value ?? 0;
  return (
    <div role="radiogroup" aria-label={t('movie.yourRating')} className="flex" onMouseLeave={() => setHover(null)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={t('movie.stars', { count: n })}
          onMouseEnter={() => setHover(n)}
          onClick={() => rate.mutate(value === n ? null : n)}
          className="grid size-11 place-items-center rounded-full transition-transform hover:scale-110 active:scale-95"
        >
          <Star aria-hidden="true" className={`size-6 transition-colors ${n <= shown ? 'fill-lamp text-lamp' : 'text-paper/30'}`} />
        </button>
      ))}
    </div>
  );
}
