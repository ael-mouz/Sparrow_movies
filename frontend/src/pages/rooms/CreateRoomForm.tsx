import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Alert, Field } from '../../components/form';
import { Modal } from '../../components/Modal';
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
    <Modal title={t('rooms.createTitle')} onClose={onCancel} closeLabel={t('rooms.cancel')}>
      <p className="-mt-2 mb-5 text-sm text-haze">{t('rooms.createHelp')}</p>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Field label={t('rooms.name')} name="room-name" value={name} maxLength={60} placeholder={t('rooms.namePlaceholder')} error={nameError} onChange={(e) => setName(e.target.value)} />
        <Field label={t('rooms.startsAtLabel')} name="room-start" type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
        {create.isError && <Alert>{create.error.message}</Alert>}
        <div className="mt-2 flex justify-end gap-2">
          <button type="button" onClick={onCancel} className="btn btn-quiet">{t('rooms.cancel')}</button>
          <button type="submit" disabled={create.isPending} className="btn btn-lamp">{t('rooms.create')}</button>
        </div>
      </form>
    </Modal>
  );
}
