import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ME_KEY, useMe, type Me } from '../../auth/useAuth';
import { Avatar } from '../../components/Avatar';
import { Alert, Field, SubmitButton } from '../../components/form';
import { api } from '../../lib/api';
import { check, rules, type Errors } from '../../lib/validation';

const MAX_AVATAR = 2 * 1024 * 1024;
const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

export function ProfilePage() {
  const { t } = useTranslation();
  const me = useMe().data!;
  const qc = useQueryClient();
  const [errors, setErrors] = useState<Errors>({});
  const [avatarError, setAvatarError] = useState<string>();

  const save = useMutation({
    mutationFn: (body: Record<string, string>) => api<Me>('/users/me', { method: 'PATCH', body: JSON.stringify(body) }),
    onSuccess: (updated) => qc.setQueryData(ME_KEY, updated),
  });

  const avatar = useMutation({
    mutationFn: async (file: File | null) => {
      if (!file) return api<Me>('/users/me/avatar', { method: 'DELETE' });
      const body = new FormData();
      body.append('avatar', file);
      return api<Me>('/users/me/avatar', { method: 'PUT', body });
    },
    onSuccess: (updated) => qc.setQueryData(ME_KEY, updated),
  });

  function onAvatar(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!AVATAR_TYPES.includes(file.type)) return setAvatarError(t('profile.avatarType'));
    if (file.size > MAX_AVATAR) return setAvatarError(t('profile.avatarSize'));
    setAvatarError(undefined);
    avatar.mutate(file);
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const errs = check(values, { email: rules.email, username: rules.username, firstName: rules.name, lastName: rules.name });
    if (values.newPassword) {
      const p = rules.password(values.newPassword);
      if (p) errs.newPassword = p;
    }
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const body: Record<string, string> = {
      email: values.email!,
      username: values.username!,
      firstName: values.firstName!,
      lastName: values.lastName!,
      language: values.language!,
    };
    if (values.newPassword) {
      body.newPassword = values.newPassword;
      if (me.hasPassword) body.currentPassword = values.currentPassword ?? '';
    }
    save.mutate(body);
  }

  const err = (k: string) => (errors[k] ? t(errors[k]) : undefined);

  return (
    <section className="mx-auto w-full max-w-3xl px-5 pt-8">
      <div className="flex flex-wrap items-center gap-6">
        <Avatar url={me.avatarUrl} name={me.username} size={96} />
        <div className="flex min-w-0 flex-col gap-3">
          <h1 className="font-display text-4xl font-extrabold">{t('profile.title')}</h1>
        <div className="flex flex-wrap gap-2">
          <label className="btn btn-sm btn-soft focus-within:outline-2 focus-within:outline-lamp">
            {t('profile.changeAvatar')}
            <input type="file" accept={AVATAR_TYPES.join(',')} className="sr-only" onChange={onAvatar} />
          </label>
          {me.avatarUrl && (
            <button type="button" className="btn btn-sm btn-quiet" onClick={() => avatar.mutate(null)}>
              {t('profile.removeAvatar')}
            </button>
          )}
        </div>
        </div>
      </div>
      {(avatarError || avatar.error) && <Alert>{avatarError ?? avatar.error?.message}</Alert>}

      <form noValidate onSubmit={onSubmit} className="panel mt-8 flex flex-col gap-5 p-6 sm:p-8">
        {save.error && <Alert>{save.error.message}</Alert>}
        {save.isSuccess && <Alert tone="ok">{t('profile.saved')}</Alert>}
        <Field label={t('auth.email')} name="email" type="email" defaultValue={me.email} maxLength={254} error={err('email')} />
        <Field label={t('auth.username')} name="username" defaultValue={me.username} maxLength={30} error={err('username')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('auth.firstName')} name="firstName" defaultValue={me.firstName} maxLength={50} error={err('firstName')} />
          <Field label={t('auth.lastName')} name="lastName" defaultValue={me.lastName} maxLength={50} error={err('lastName')} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="f-language" className="text-sm font-semibold text-paper/85">
            {t('profile.language')}
          </label>
          <select id="f-language" name="language" defaultValue={me.language} className="field cursor-pointer">
            <option value="en">English</option>
            <option value="fr">Français</option>
          </select>
        </div>
        <fieldset className="mt-2 flex min-w-0 flex-col gap-4 border-t border-line pt-6">
          <legend className="float-left mb-1 font-display text-lg font-bold">{t('profile.changePassword')}</legend>
          {me.hasPassword && (
            <Field label={t('profile.currentPassword')} name="currentPassword" type="password" autoComplete="current-password" maxLength={128} />
          )}
          <Field label={t('auth.newPassword')} name="newPassword" type="password" autoComplete="new-password" maxLength={128} error={err('newPassword')} />
        </fieldset>
        <SubmitButton busy={save.isPending}>{t('profile.save')}</SubmitButton>
      </form>
      <Link to="/developers" className="lift mt-10 flex items-center justify-between gap-4 rounded-2xl p-6 ring-1 ring-line hover:bg-paper/5">
        <span>
          <span className="block font-display text-lg font-bold">{t('apiClients.title')}</span>
          <span className="block text-sm text-haze">{t('apiClients.summary')}</span>
        </span>
        <ArrowRight aria-hidden="true" className="size-5 shrink-0 text-haze" />
      </Link>
    </section>
  );
}
