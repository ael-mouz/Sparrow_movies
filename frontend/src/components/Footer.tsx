import { useTranslation } from 'react-i18next';

export function Footer() {
  const { t } = useTranslation();
  return (
    <footer className="mx-auto w-full max-w-[90rem] px-5 py-10 text-sm text-haze sm:px-10">
      <p>{t('footer.rights', { year: new Date().getFullYear() })}</p>
    </footer>
  );
}
