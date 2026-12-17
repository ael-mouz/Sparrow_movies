import { useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import type { MovieDetails } from './types';

/** Start loading a film's page while the pointer is on its card, so it opens at once. */
export function usePrefetchMovie(id: string) {
  const qc = useQueryClient();
  return () =>
    void qc.prefetchQuery({ queryKey: ['movie', id], queryFn: () => api<MovieDetails>(`/movies/${encodeURIComponent(id)}`), staleTime: 60_000 });
}
