import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

export function HomePage() {
  const { t } = useTranslation();
  return (
    <section className="glass mx-auto my-auto w-full max-w-3xl p-8 text-center sm:p-12">
      <h1 className="text-3xl font-semibold sm:text-5xl">{t('home.title')}</h1>
      <p className="mx-auto mt-4 max-w-xl text-white/75">{t('home.subtitle')}</p>
      <Link
        to="/library"
        className="mt-8 inline-block rounded-full bg-curtain px-6 py-3 font-medium shadow-lg shadow-curtain/30 hover:bg-curtain-light"
      >
        {t('home.cta')}
      </Link>
    </section>
  );
}
