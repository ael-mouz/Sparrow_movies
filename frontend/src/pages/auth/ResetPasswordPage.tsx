import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ME_KEY, type Me } from '../../auth/useAuth';
import { Alert, Field, FormCard, SubmitButton } from '../../components/form';
import { api } from '../../lib/api';
import { rules, type Errors } from '../../lib/validation';

export function ResetPasswordPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const token = params.get('token') ?? '';
  const [errors, setErrors] = useState<Errors>({});

  const reset = useMutation({
    mutationFn: (password: string) => api<Me>('/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, password }) }),
    onSuccess: (me) => {
      qc.setQueryData(ME_KEY, me);
      void navigate('/library', { replace: true });
    },
  });

  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    return (
      <FormCard title={t('auth.resetTitle')}>
        <Alert>{t('auth.resetInvalid')}</Alert>
        <Link to="/forgot-password" className="mt-4 block text-center underline">
          {t('auth.sendLink')}
        </Link>
      </FormCard>
    );
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const password = String(data.get('password') ?? '');
    const errs: Errors = {};
    errs.password = rules.password(password);
    if (!errs.password && password !== data.get('confirm')) errs.confirm = 'validation.confirm';
    setErrors(errs);
    if (!errs.password && !errs.confirm) reset.mutate(password);
  }

  return (
    <FormCard title={t('auth.resetTitle')}>
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        {reset.error && <Alert>{reset.error.message}</Alert>}
        <Field label={t('auth.newPassword')} name="password" type="password" autoComplete="new-password" maxLength={128} error={errors.password && t(errors.password)} />
        <Field label={t('auth.confirm')} name="confirm" type="password" autoComplete="new-password" maxLength={128} error={errors.confirm && t(errors.confirm)} />
        <SubmitButton busy={reset.isPending}>{t('auth.savePassword')}</SubmitButton>
      </form>
    </FormCard>
  );
}
