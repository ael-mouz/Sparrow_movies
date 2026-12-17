import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BarChart3, Bookmark, CalendarDays, Clapperboard, LogOut, Search, Ticket, Tv, User } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, useNavigate } from 'react-router';
import { ME_KEY, useLogout, useMe, type Me } from '../auth/useAuth';
import { languages, type Language } from '../i18n';
import { api } from '../lib/api';
import { Avatar } from './Avatar';
import { CommandPalette, usePaletteShortcut } from './CommandPalette';
import { Wordmark } from './Logo';

export function Header() {
  const { t } = useTranslation();
  const me = useMe().data;
  const [scrolled, setScrolled] = useState(false);
  const [palette, setPalette] = useState(false);
  usePaletteShortcut(setPalette);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const link = ({ isActive }: { isActive: boolean }) =>
    `draw-line px-1 py-2 text-[0.9375rem] transition-colors ${isActive ? 'text-paper' : 'text-haze hover:text-paper'}`;

  return (
    <>
      <header
        className={`fixed inset-x-0 top-0 z-40 transition-[background-color,box-shadow] duration-300 ${
          scrolled ? 'bg-night/85 shadow-[0_1px_0_var(--color-line)] backdrop-blur-xl' : 'bg-gradient-to-b from-night/85 to-transparent'
        }`}
      >
        <div className="wrap flex h-[4.5rem] items-center gap-6">
          <Link to={me ? '/library' : '/'} viewTransition className="shrink-0 rounded-lg" aria-label={t('nav.home')}>
            <Wordmark />
          </Link>

          {me && (
            <nav className="hidden items-center gap-5 md:flex" aria-label={t('nav.main')}>
              <NavLink to="/library" viewTransition className={link}>{t('nav.library')}</NavLink>
              <NavLink to="/coming-soon" viewTransition className={link}>{t('nav.soon')}</NavLink>
              <NavLink to="/watchlist" viewTransition className={link}>{t('nav.watchlist')}</NavLink>
              <NavLink to="/rooms" viewTransition className={link}>{t('nav.rooms')}</NavLink>
            </nav>
          )}

          <span className="flex-1" />

          {me ? (
            <>
              <button
                type="button"
                onClick={() => setPalette(true)}
                className="hidden h-11 items-center gap-3 rounded-full bg-paper/6 pl-4 pr-2 text-sm text-haze ring-1 ring-line transition hover:text-paper hover:ring-paper/25 md:flex"
              >
                <Search aria-hidden="true" className="size-4" />
                {t('nav.search')}
                <kbd className="rounded-md bg-paper/8 px-1.5 py-0.5 font-mono text-[11px]">Ctrl K</kbd>
              </button>
              <AccountMenu me={me} />
            </>
          ) : (
            <>
              <LanguageSwitch />
              <Link to="/login" className="btn btn-sm btn-quiet">{t('nav.login')}</Link>
              <Link to="/register" className="btn btn-sm btn-lamp hidden sm:inline-flex">{t('home.cta')}</Link>
            </>
          )}
        </div>
      </header>
      {me && <TabBar onSearch={() => setPalette(true)} />}
      {me && <CommandPalette open={palette} onClose={() => setPalette(false)} />}
    </>
  );
}

/** Phones and small tablets: the main places as a bar at the bottom, in thumb reach. */
function TabBar({ onSearch }: { onSearch: () => void }) {
  const { t } = useTranslation();
  const tab = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-[11px] ${isActive ? 'text-lamp' : 'text-haze'}`;
  return (
    <nav aria-label={t('nav.main')} className="fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-night/92 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden">
      <NavLink to="/library" viewTransition className={tab}><Clapperboard aria-hidden="true" className="size-5" />{t('nav.library')}</NavLink>
      <NavLink to="/coming-soon" viewTransition className={tab}><CalendarDays aria-hidden="true" className="size-5" />{t('nav.soonShort')}</NavLink>
      <button type="button" onClick={onSearch} className={tab({ isActive: false })}><Search aria-hidden="true" className="size-5" />{t('nav.search')}</button>
      <NavLink to="/watchlist" viewTransition className={tab}><Bookmark aria-hidden="true" className="size-5" />{t('nav.watchlistShort')}</NavLink>
      <NavLink to="/rooms" viewTransition className={tab}><Tv aria-hidden="true" className="size-5" />{t('nav.rooms')}</NavLink>
    </nav>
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
          className={`min-h-9 rounded-full px-2.5 py-1.5 transition-colors ${i18n.resolvedLanguage === code ? 'bg-paper text-night' : 'text-haze hover:text-paper'}`}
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
        <Avatar url={me.avatarUrl} name={me.username} size={40} />
      </button>
      {open && (
        <div role="menu" className="panel absolute right-0 top-12 w-60 origin-top-right animate-[rise_.18s_var(--ease-out-soft)] p-2 shadow-2xl shadow-black/50">
          <p className="truncate px-3 pb-2 pt-1.5 text-sm text-haze">{me.username}</p>
          {([
            ['/profile', User, 'nav.profile'],
            ['/profile/stubs', Ticket, 'nav.stubs'],
            ['/profile/year', BarChart3, 'nav.year'],
          ] as const).map(([to, Icon, key]) => (
            <Link key={to} role="menuitem" to={to} viewTransition onClick={() => setOpen(false)} className="flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-sm hover:bg-paper/6">
              <Icon aria-hidden="true" className="size-4 text-haze" /> {t(key)}
            </Link>
          ))}
          <div className="flex items-center justify-between px-3 py-2">
            <span className="text-sm text-haze">{t('profile.language')}</span>
            <LanguageSwitch />
          </div>
          <button
            role="menuitem"
            type="button"
            onClick={() => logout.mutate(undefined, { onSuccess: () => void navigate('/') })}
            className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm hover:bg-paper/6"
          >
            <LogOut aria-hidden="true" className="size-4 text-haze" /> {t('nav.logout')}
          </button>
        </div>
      )}
    </div>
  );
}
