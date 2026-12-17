import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LogOut, Search, User, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, useLocation, useNavigate, useSearchParams } from 'react-router';
import { ME_KEY, useLogout, useMe, type Me } from '../auth/useAuth';
import { languages, type Language } from '../i18n';
import { api } from '../lib/api';
import { Avatar } from './Avatar';
import { Logo } from './Logo';

export function Header() {
  const { t } = useTranslation();
  const me = useMe().data;
  const { pathname } = useLocation();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const link = ({ isActive }: { isActive: boolean }) =>
    `rounded-full px-3.5 py-2 text-[0.9375rem] font-semibold transition-colors ${isActive ? 'text-paper' : 'text-haze hover:text-paper'}`;

  return (
    <header
      className={`sticky top-0 z-40 transition-[background-color,box-shadow] duration-300 ${
        scrolled ? 'bg-night/85 shadow-[0_1px_0_var(--color-line)] backdrop-blur-xl' : 'bg-gradient-to-b from-night/80 to-transparent'
      }`}
    >
      <div className="mx-auto flex h-16 w-full max-w-[90rem] items-center gap-2 px-5 sm:gap-4 sm:px-10">
        <Link to={me ? '/library' : '/'} className="flex shrink-0 items-center gap-2.5" aria-label="Sparrow">
          <Logo />
          <span className="hidden font-display text-xl font-bold tracking-tight sm:inline">Sparrow</span>
        </Link>

        {me && (
          <nav className="flex items-center" aria-label="Main">
            <NavLink to="/library" className={link}>
              {t('nav.library')}
            </NavLink>
            <NavLink to="/rooms" className={link}>
              {t('nav.rooms')}
            </NavLink>
          </nav>
        )}

        <span className="flex-1" />

        {me ? (
          <>
            <SearchBox key={pathname === '/library' ? 'library' : 'other'} />
            <AccountMenu me={me} />
          </>
        ) : (
          <>
            <LanguageSwitch />
            <Link to="/login" className="btn btn-sm btn-quiet">
              {t('nav.login')}
            </Link>
            <Link to="/register" className="btn btn-sm btn-lamp">
              {t('auth.register')}
            </Link>
          </>
        )}
      </div>
    </header>
  );
}

function SearchBox() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const current = params.get('q') ?? '';
  const [open, setOpen] = useState(current !== '');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="btn btn-sm btn-quiet px-2.5" aria-label={t('nav.search')}>
        <Search className="size-5" />
      </button>
    );
  }
  return (
    <form
      role="search"
      className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-full bg-paper/8 px-3.5 ring-1 ring-line focus-within:ring-lamp sm:max-w-xs"
      onSubmit={(e) => {
        e.preventDefault();
        const q = String(new FormData(e.currentTarget).get('q') ?? '').trim();
        void navigate(q ? `/library?q=${encodeURIComponent(q)}` : '/library');
      }}
    >
      <Search aria-hidden="true" className="size-4 shrink-0 text-haze" />
      <label htmlFor="site-search" className="sr-only">
        {t('nav.search')}
      </label>
      <input
        ref={input}
        id="site-search"
        name="q"
        type="search"
        maxLength={100}
        defaultValue={current}
        placeholder={t('nav.search')}
        onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
        className="w-full min-w-0 bg-transparent text-sm placeholder:text-haze focus:outline-none [&::-webkit-search-cancel-button]:hidden"
      />
      <button
        type="button"
        aria-label={t('movie.cancel')}
        onClick={() => {
          setOpen(false);
          if (current) void navigate('/library');
        }}
        className="text-haze hover:text-paper"
      >
        <X className="size-4" />
      </button>
    </form>
  );
}

function useSaveLanguage() {
  const { i18n } = useTranslation();
  const me = useMe().data;
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: (language: Language) => api<Me>('/users/me', { method: 'PATCH', body: JSON.stringify({ language }) }),
    onSuccess: (updated) => qc.setQueryData(ME_KEY, updated),
  });
  return (lang: Language) => {
    void i18n.changeLanguage(lang);
    if (me) save.mutate(lang);
  };
}

function LanguageSwitch() {
  const { t, i18n } = useTranslation();
  const change = useSaveLanguage();
  return (
    <div role="radiogroup" aria-label={t('profile.language')} className="flex rounded-full bg-paper/6 p-0.5 text-xs font-bold">
      {(Object.keys(languages) as Language[]).map((code) => (
        <button
          key={code}
          type="button"
          role="radio"
          aria-checked={i18n.resolvedLanguage === code}
          aria-label={languages[code]}
          onClick={() => change(code)}
          className={`rounded-full px-2.5 py-1.5 transition-colors ${i18n.resolvedLanguage === code ? 'bg-paper text-night' : 'text-haze hover:text-paper'}`}
        >
          {code.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

function AccountMenu({ me }: { me: Me }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const logout = useLogout();
  const navigate = useNavigate();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  return (
    <div ref={box} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('nav.profile')}
        onClick={() => setOpen(!open)}
        className="block rounded-full ring-2 ring-transparent transition hover:ring-paper/20"
      >
        <Avatar url={me.avatarUrl} name={me.username} size={36} />
      </button>
      {open && (
        <div role="menu" className="panel absolute right-0 top-12 w-60 origin-top-right animate-[rise_.18s_var(--ease-out-soft)] p-2 shadow-2xl shadow-black/50">
          <p className="truncate px-3 pb-2 pt-1.5 text-sm text-haze">{me.username}</p>
          <Link role="menuitem" to="/profile" onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold hover:bg-paper/6">
            <User className="size-4 text-haze" /> {t('nav.profile')}
          </Link>
          <div className="flex items-center justify-between px-3 py-2">
            <span className="text-sm text-haze">{t('profile.language')}</span>
            <LanguageSwitch />
          </div>
          <button
            role="menuitem"
            type="button"
            onClick={() => logout.mutate(undefined, { onSuccess: () => void navigate('/') })}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold hover:bg-paper/6"
          >
            <LogOut className="size-4 text-haze" /> {t('nav.logout')}
          </button>
        </div>
      )}
    </div>
  );
}
