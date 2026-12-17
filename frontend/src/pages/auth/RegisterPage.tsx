import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { ME_KEY, type Me } from '../../auth/useAuth';
import { Alert, Field, FormCard, SubmitButton } from '../../components/form';
import i18n from '../../i18n';
import { api } from '../../lib/api';
import { check, rules, type Errors } from '../../lib/validation';

export function RegisterPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [errors, setErrors] = useState<Errors>({});

  const register = useMutation({
    mutationFn: (body: Record<string, string>) => api<Me>('/auth/register', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: (me) => {
      qc.setQueryData(ME_KEY, me);
      void navigate('/library', { replace: true });
    },
  });

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const errs = check(values, {
      email: rules.email,
      username: rules.username,
      firstName: rules.name,
      lastName: rules.name,
      password: rules.password,
    });
    if (!errs.password && values.password !== values.confirm) errs.confirm = 'validation.confirm';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    register.mutate({
      email: values.email!,
      username: values.username!,
      firstName: values.firstName!,
      lastName: values.lastName!,
      password: values.password!,
      language: i18n.resolvedLanguage === 'fr' ? 'fr' : 'en',
    });
  }

  const err = (k: string) => (errors[k] ? t(errors[k]) : undefined);

  return (
    <FormCard title={t('auth.registerTitle')}>
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        {register.error && <Alert>{register.error.message}</Alert>}
        <Field label={t('auth.email')} name="email" type="email" autoComplete="email" maxLength={254} error={err('email')} />
        <Field label={t('auth.username')} name="username" autoComplete="username" maxLength={30} error={err('username')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('auth.firstName')} name="firstName" autoComplete="given-name" maxLength={50} error={err('firstName')} />
          <Field label={t('auth.lastName')} name="lastName" autoComplete="family-name" maxLength={50} error={err('lastName')} />
        </div>
        <Field label={t('auth.password')} name="password" type="password" autoComplete="new-password" maxLength={128} error={err('password')} />
        <Field label={t('auth.confirm')} name="confirm" type="password" autoComplete="new-password" maxLength={128} error={err('confirm')} />
        <SubmitButton busy={register.isPending}>{t('auth.register')}</SubmitButton>
      </form>
      <p className="mt-6 text-center text-sm text-white/70">
        {t('auth.haveAccount')}{' '}
        <Link to="/login" className="font-medium text-white underline">
          {t('auth.login')}
        </Link>
      </p>
    </FormCard>
  );
}
