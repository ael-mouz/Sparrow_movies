import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import logo from '../assets/logo.png';
import { languages, type Language } from '../i18n';

export function Header() {
  const { t, i18n } = useTranslation();

  return (
    <header className="sticky top-0 z-20 flex items-center gap-3 px-4 py-3 sm:px-8">
      <Link to="/" className="flex shrink-0 items-center gap-2" aria-label="Sparrow home">
        <img src={logo} alt="" width={40} height={40} className="size-10" />
        <span className="hidden text-lg font-semibold tracking-wide sm:inline">Sparrow</span>
      </Link>

      <form role="search" className="glass mx-auto flex w-full max-w-md items-center gap-2 rounded-full px-4 py-2" onSubmit={(e) => e.preventDefault()}>
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 shrink-0 fill-none stroke-white/70 stroke-2">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <label htmlFor="site-search" className="sr-only">
          {t('nav.search')}
        </label>
        <input
          id="site-search"
          name="q"
          type="search"
          maxLength={100}
          placeholder={t('nav.search')}
          className="w-full bg-transparent text-sm placeholder:text-white/50 focus:outline-none"
        />
      </form>

      <label htmlFor="lang" className="sr-only">
        Language
      </label>
      <select
        id="lang"
        value={i18n.resolvedLanguage}
        onChange={(e) => void i18n.changeLanguage(e.target.value as Language)}
        className="glass rounded-full bg-hall/60 px-3 py-2 text-sm"
      >
        {Object.entries(languages).map(([code, label]) => (
          <option key={code} value={code} className="bg-hall" aria-label={label}>
            {code.toUpperCase()}
          </option>
        ))}
      </select>

      <Link to="/login" className="glass shrink-0 rounded-full px-4 py-2 text-sm font-medium hover:bg-white/10">
        {t('nav.login')}
      </Link>
    </header>
  );
}
