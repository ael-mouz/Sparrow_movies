import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { Avatar } from '../../components/Avatar';
import { api } from '../../lib/api';

interface PublicUser {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
  createdAt: string;
}

export function UserPage() {
  const { t, i18n } = useTranslation();
  const { id = '' } = useParams();
  const user = useQuery({ queryKey: ['user', id], queryFn: () => api<PublicUser>(`/users/${encodeURIComponent(id)}`), retry: false });

  if (user.isPending) return <p className="m-auto text-white/60">…</p>;
  if (user.isError) return <p className="glass m-auto p-6">{t('profile.notFound')}</p>;
  const u = user.data;
  return (
    <section className="glass mx-auto my-8 flex w-full max-w-md flex-col items-center gap-3 p-8 text-center">
      <Avatar url={u.avatarUrl} name={u.username} size={112} />
      <h1 className="text-2xl font-semibold">
        {u.firstName} {u.lastName}
      </h1>
      <p className="text-white/70">@{u.username}</p>
      <p className="text-sm text-white/50">
        {t('profile.memberSince', { date: new Date(u.createdAt).toLocaleDateString(i18n.resolvedLanguage) })}
      </p>
    </section>
  );
}
