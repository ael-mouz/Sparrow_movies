import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

export function Footer() {
  const { t } = useTranslation();
  return (
    <footer className="mx-auto flex w-full max-w-[90rem] flex-wrap items-center justify-between gap-4 px-5 py-10 text-sm text-haze sm:px-10">
      <p>{t('footer.rights', { year: new Date().getFullYear() })}</p>
      <Link to="/developers" className="inline-flex min-h-11 items-center hover:text-paper">{t('dev.footer')}</Link>
    </footer>
  );
}
