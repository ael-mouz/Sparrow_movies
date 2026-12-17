import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Field, FormCard, SubmitButton } from '../../components/form';
import { api } from '../../lib/api';
import { rules } from '../../lib/validation';

export function ForgotPasswordPage() {
  const { t } = useTranslation();
  const [error, setError] = useState<string>();
  const forgot = useMutation({
    mutationFn: (email: string) => api<void>('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) }),
  });

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get('email') ?? '');
    const err = rules.email(email);
    setError(err);
    if (!err) forgot.mutate(email);
  }

  return (
    <FormCard title={t('auth.forgotTitle')}>
      {forgot.isSuccess ? (
        <Alert tone="ok">{t('auth.forgotSent')}</Alert>
      ) : (
        <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
          {forgot.error && <Alert>{forgot.error.message}</Alert>}
          <p className="text-sm text-white/70">{t('auth.forgotHelp')}</p>
          <Field label={t('auth.email')} name="email" type="email" autoComplete="email" maxLength={254} error={error && t(error)} />
          <SubmitButton busy={forgot.isPending}>{t('auth.sendLink')}</SubmitButton>
        </form>
      )}
    </FormCard>
  );
}
