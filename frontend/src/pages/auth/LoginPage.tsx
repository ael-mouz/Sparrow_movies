import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ME_KEY, useProviders, type Me } from '../../auth/useAuth';
import { Alert, Field, FormCard, SubmitButton } from '../../components/form';
import { api, ApiError } from '../../lib/api';
import { safeNext } from '../../lib/safeNext';
import { check, rules, type Errors } from '../../lib/validation';

const PROVIDER_LABEL: Record<string, string> = { '42': '42', github: 'GitHub' };

export function LoginPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const providers = useProviders();
  const [errors, setErrors] = useState<Errors>({});
  const oauthError = params.get('error');

  const login = useMutation({
    mutationFn: (body: { username: string; password: string }) =>
      api<Me>('/auth/login', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: (me) => {
      qc.setQueryData(ME_KEY, me);
      void navigate(safeNext(params.get('next')), { replace: true });
    },
  });

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const errs = check(values, { username: rules.required, password: rules.required });
    setErrors(errs);
    if (Object.keys(errs).length === 0) login.mutate({ username: values.username!, password: values.password! });
  }

  return (
    <FormCard title={t('auth.loginTitle')}>
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        {oauthError && <Alert>{t(`auth.oauthErrors.${oauthError}`, { defaultValue: t('auth.oauthErrors.oauth_failed') })}</Alert>}
        {login.error && <Alert>{login.error instanceof ApiError && login.error.status === 401 ? t('auth.badCredentials') : login.error.message}</Alert>}
        <Field label={t('auth.username')} name="username" autoComplete="username" maxLength={30} error={errors.username && t(errors.username)} />
        <Field label={t('auth.password')} name="password" type="password" autoComplete="current-password" maxLength={128} error={errors.password && t(errors.password)} />
        <Link to="/forgot-password" className="self-end text-sm text-white/70 underline">
          {t('auth.forgot')}
        </Link>
        <SubmitButton busy={login.isPending}>{t('auth.login')}</SubmitButton>
      </form>

      {!!providers.data?.providers.length && (
        <div className="mt-6 flex flex-col gap-3">
          <p className="text-center text-xs uppercase tracking-widest text-white/50">{t('auth.or')}</p>
          {providers.data.providers.map((p) => (
            <a key={p} href={`/api/auth/oauth/${p}`} className="glass rounded-full px-6 py-2.5 text-center font-medium hover:bg-white/10">
              {t('auth.continueWith', { provider: PROVIDER_LABEL[p] ?? p })}
            </a>
          ))}
        </div>
      )}

      <p className="mt-6 text-center text-sm text-white/70">
        {t('auth.noAccount')}{' '}
        <Link to="/register" className="font-medium text-white underline">
          {t('auth.register')}
        </Link>
      </p>
    </FormCard>
  );
}
