import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useMe } from '../../auth/useAuth';
import { Avatar } from '../../components/Avatar';
import { Alert } from '../../components/form';
import { api } from '../../lib/api';
import type { Comment } from '../../lib/types';

export function Comments({ movieId }: { movieId: string }) {
  const { t, i18n } = useTranslation();
  const me = useMe().data;
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const key = ['comments', movieId];
  const list = useQuery({ queryKey: key, queryFn: () => api<{ comments: Comment[] }>(`/movies/${movieId}/comments`) });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: key });
    void qc.invalidateQueries({ queryKey: ['movie', movieId] });
  };

  const post = useMutation({
    mutationFn: (body: string) => api<Comment>(`/movies/${movieId}/comments`, { method: 'POST', body: JSON.stringify({ body }) }),
    onSuccess: () => {
      setText('');
      refresh();
    },
  });
  const edit = useMutation({
    mutationFn: (c: { id: string; body: string }) => api<Comment>(`/comments/${c.id}`, { method: 'PATCH', body: JSON.stringify({ body: c.body }) }),
    onSuccess: () => {
      setEditing(null);
      refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api<void>(`/comments/${id}`, { method: 'DELETE' }),
    onSuccess: refresh,
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (text.trim()) post.mutate(text.trim());
  }

  const error = post.error ?? edit.error ?? remove.error;

  return (
    <section aria-labelledby="comments-title" className="glass p-5 sm:p-6">
      <h2 id="comments-title" className="mb-4 text-lg font-semibold">
        {t('movie.comments')} {list.data && <span className="text-white/50">({list.data.comments.length})</span>}
      </h2>
      <form onSubmit={submit} className="mb-6 flex flex-col gap-2">
        <label htmlFor="new-comment" className="sr-only">{t('movie.writeComment')}</label>
        <textarea
          id="new-comment"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={1000}
          rows={3}
          placeholder={t('movie.writeComment')}
          className="w-full resize-y rounded-xl border border-white/20 bg-black/30 px-4 py-3 placeholder:text-white/40 focus:border-screen focus:outline-none"
        />
        <div className="flex items-center justify-between text-xs text-white/50">
          <span>{text.length}/1000</span>
          <button type="submit" disabled={!text.trim() || post.isPending} className="rounded-full bg-curtain px-5 py-2 text-sm font-medium text-white hover:bg-curtain-light disabled:opacity-50">
            {t('movie.post')}
          </button>
        </div>
      </form>
      {error && <Alert>{error.message}</Alert>}
      <ul className="flex flex-col gap-4">
        {list.data?.comments.map((c) => (
          <li key={c.id} className="flex gap-3">
            <Link to={`/users/${c.author.id}`} className="shrink-0" aria-label={c.author.username}>
              <Avatar url={c.author.avatarUrl} name={c.author.username} size={36} />
            </Link>
            <div className="min-w-0 flex-1">
              <p className="text-sm">
                <Link to={`/users/${c.author.id}`} className="font-semibold hover:underline">{c.author.username}</Link>{' '}
                <time dateTime={c.createdAt} className="text-xs text-white/50">
                  {new Date(c.createdAt).toLocaleString(i18n.resolvedLanguage)}
                </time>
              </p>
              {editing?.id === c.id ? (
                <form
                  className="mt-1 flex flex-col gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (editing.body.trim()) edit.mutate({ id: c.id, body: editing.body.trim() });
                  }}
                >
                  <label htmlFor={`edit-${c.id}`} className="sr-only">{t('movie.edit')}</label>
                  <textarea id={`edit-${c.id}`} value={editing.body} maxLength={1000} onChange={(e) => setEditing({ id: c.id, body: e.target.value })}
                    className="rounded-xl border border-white/20 bg-black/30 px-3 py-2" />
                  <div className="flex gap-2 text-sm">
                    <button type="submit" className="underline">{t('movie.save')}</button>
                    <button type="button" className="text-white/60 underline" onClick={() => setEditing(null)}>{t('movie.cancel')}</button>
                  </div>
                </form>
              ) : (
                <p className="mt-1 whitespace-pre-wrap break-words text-white/85">{c.body}</p>
              )}
              {me?.id === c.author.id && editing?.id !== c.id && (
                <div className="mt-1 flex gap-3 text-xs text-white/50">
                  <button type="button" className="hover:text-white" onClick={() => setEditing({ id: c.id, body: c.body })}>{t('movie.edit')}</button>
                  <button type="button" className="hover:text-white" onClick={() => remove.mutate(c.id)}>{t('movie.delete')}</button>
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
