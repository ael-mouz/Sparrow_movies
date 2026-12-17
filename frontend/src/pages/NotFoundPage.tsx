import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <section className="m-auto flex max-w-md flex-col items-center gap-4 px-5 text-center">
      <p className="font-display text-8xl font-extrabold text-paper/15">404</p>
      <h1 className="font-display text-3xl font-bold">{t('notFound.title')}</h1>
      <Link to="/" className="btn btn-lamp mt-2">{t('notFound.back')}</Link>
    </section>
  );
}
