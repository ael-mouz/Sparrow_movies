import { useTranslation } from 'react-i18next';

export function LibraryPage() {
  const { t } = useTranslation();
  return (
    <section className="glass mx-auto my-auto max-w-xl p-8 text-center">
      <h1 className="text-2xl font-semibold">{t('nav.library')}</h1>
      <p className="mt-2 text-white/70">{t('library.soon')}</p>
    </section>
  );
}
