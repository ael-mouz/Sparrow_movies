import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import logo from '../assets/logo.png';
import { ME_KEY, useLogout, useMe, type Me } from '../auth/useAuth';
import { languages, type Language } from '../i18n';
import { api } from '../lib/api';
import { Avatar } from './Avatar';

export function Header() {
  const { t, i18n } = useTranslation();
  const me = useMe().data;
  const logout = useLogout();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const saveLanguage = useMutation({
    mutationFn: (language: Language) => api<Me>('/users/me', { method: 'PATCH', body: JSON.stringify({ language }) }),
    onSuccess: (updated) => qc.setQueryData(ME_KEY, updated),
  });

  function changeLanguage(lang: Language) {
    void i18n.changeLanguage(lang);
    if (me) saveLanguage.mutate(lang);
  }

  return (
    <header className="sticky top-0 z-20 flex items-center gap-2 bg-gradient-to-b from-hall/90 to-transparent px-4 py-3 sm:gap-3 sm:px-8">
      <Link to={me ? '/library' : '/'} className="flex shrink-0 items-center gap-2" aria-label="Sparrow">
        <img src={logo} alt="" width={40} height={40} className="size-10" />
        <span className="hidden text-lg font-semibold tracking-wide md:inline">Sparrow</span>
      </Link>

      {me ? (
        <form
          role="search"
          className="glass mx-auto flex min-w-0 flex-1 items-center gap-2 rounded-full px-4 py-2 sm:max-w-md"
          onSubmit={(e) => {
            e.preventDefault();
            const q = String(new FormData(e.currentTarget).get('q') ?? '').trim();
            void navigate(q ? `/library?q=${encodeURIComponent(q)}` : '/library');
          }}
        >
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
            className="w-full min-w-0 bg-transparent text-sm placeholder:text-white/50 focus:outline-none"
          />
        </form>
      ) : (
        <span className="flex-1" />
      )}

      <label htmlFor="lang" className="sr-only">
        {t('profile.language')}
      </label>
      <select
        id="lang"
        value={i18n.resolvedLanguage}
        onChange={(e) => changeLanguage(e.target.value as Language)}
        className="glass shrink-0 rounded-full bg-hall/60 px-2 py-2 text-sm"
      >
        {Object.entries(languages).map(([code, label]) => (
          <option key={code} value={code} className="bg-hall" aria-label={label}>
            {code.toUpperCase()}
          </option>
        ))}
      </select>

      {me ? (
        <>
          <Link to="/rooms" className="glass hidden shrink-0 rounded-full px-4 py-2 text-sm font-medium hover:bg-white/10 sm:block">
            🎟 {t('nav.rooms')}
          </Link>
          <Link to="/profile" className="shrink-0 rounded-full" aria-label={t('nav.profile')}>
            <Avatar url={me.avatarUrl} name={me.username} size={36} />
          </Link>
          <button
            type="button"
            onClick={() => logout.mutate(undefined, { onSuccess: () => void navigate('/') })}
            className="glass shrink-0 rounded-full px-3 py-2 text-sm font-medium hover:bg-white/10 sm:px-4"
          >
            {t('nav.logout')}
          </button>
        </>
      ) : (
        <Link to="/login" className="glass shrink-0 rounded-full px-4 py-2 text-sm font-medium hover:bg-white/10">
          {t('nav.login')}
        </Link>
      )}
    </header>
  );
}
