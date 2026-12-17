import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';

interface Health {
  status: string;
  database: string;
}

export function Footer() {
  const { t } = useTranslation();
  const health = useQuery({ queryKey: ['health'], queryFn: () => api<Health>('/health'), retry: false });
  const up = health.data?.status === 'ok';

  return (
    <footer className="flex flex-col items-center gap-2 px-4 py-6 text-xs text-white/60 sm:flex-row sm:justify-between sm:px-8">
      <p>{t('footer.rights', { year: new Date().getFullYear() })}</p>
      {!health.isPending && (
        <p className="flex items-center gap-2">
          <span aria-hidden="true" className={`size-2 rounded-full ${up ? 'bg-screen' : 'bg-curtain-light'}`} />
          {t('status.api')}: {up ? t('status.up') : t('status.down')}
        </p>
      )}
    </footer>
  );
}
