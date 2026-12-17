import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Alert, Field } from '../../components/form';
import { api } from '../../lib/api';
import type { Room } from '../../lib/types';

export function CreateRoomForm({ movieId, movieTitle, onCancel }: { movieId: string; movieTitle: string; onCancel: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [name, setName] = useState(movieTitle.slice(0, 60));
  const [startsAt, setStartsAt] = useState('');
  const [nameError, setNameError] = useState<string | undefined>();
  const create = useMutation({
    mutationFn: () =>
      api<Room>('/rooms', {
        method: 'POST',
        body: JSON.stringify({ movieId, name: name.trim(), startsAt: startsAt ? new Date(startsAt).toISOString() : null }),
      }),
    onSuccess: (room) => {
      void qc.invalidateQueries({ queryKey: ['rooms'] });
      void navigate(`/rooms/${room.id}`);
    },
  });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setNameError(t('rooms.nameRequired'));
    setNameError(undefined);
    create.mutate();
  };
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3 rounded-2xl border border-white/15 bg-black/30 p-4">
      <h2 className="font-semibold">{t('rooms.createTitle')}</h2>
      <Field label={t('rooms.name')} name="room-name" value={name} maxLength={60} placeholder={t('rooms.namePlaceholder')} error={nameError} onChange={(e) => setName(e.target.value)} />
      <Field label={t('rooms.startsAtLabel')} name="room-start" type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
      {create.isError && <Alert>{create.error.message}</Alert>}
      <div className="flex gap-2">
        <button type="submit" disabled={create.isPending} className="rounded-full bg-curtain px-5 py-2 text-sm font-medium hover:bg-curtain-light disabled:opacity-60">{t('rooms.create')}</button>
        <button type="button" onClick={onCancel} className="rounded-full px-5 py-2 text-sm hover:bg-white/10">{t('rooms.cancel')}</button>
      </div>
    </form>
  );
}
