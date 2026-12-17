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

  if (user.isPending) return <div className="mx-auto mt-16 size-28 animate-pulse rounded-full bg-paper/6" />;
  if (user.isError) return <p className="m-auto p-6 text-haze">{t('profile.notFound')}</p>;
  const u = user.data;
  return (
    <section className="mx-auto mt-14 flex w-full max-w-md flex-col items-center gap-2 px-5 text-center">
      <Avatar url={u.avatarUrl} name={u.username} size={120} />
      <h1 className="mt-4 font-display text-4xl font-extrabold">
        {u.firstName} {u.lastName}
      </h1>
      <p className="font-semibold text-paper/75">@{u.username}</p>
      <p className="text-sm text-haze">{t('profile.memberSince', { date: new Date(u.createdAt).toLocaleDateString(i18n.resolvedLanguage, { dateStyle: 'long' }) })}</p>
    </section>
  );
}
