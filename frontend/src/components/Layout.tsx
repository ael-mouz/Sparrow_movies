import { Outlet, ScrollRestoration, useLocation, useNavigation } from 'react-router';
import { useMe } from '../auth/useAuth';
import { Footer } from './Footer';
import { Header } from './Header';

export function Layout() {
  const navigation = useNavigation();
  const { pathname } = useLocation();
  const me = useMe().data;
  // the landing page draws its own closing footer
  const landing = pathname === '/' && !me;
  // a room is a full-screen theatre: nothing below the screen
  const theatre = /^\/rooms\/[^/]+$/.test(pathname);
  return (
    <div className="relative flex min-h-dvh flex-col">
      <a href="#content" className="sr-only z-[70] rounded-lg bg-lamp px-4 py-2 text-night focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
        Skip to content
      </a>
      {navigation.state !== 'idle' && (
        <div role="progressbar" aria-label="Loading" className="fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden">
          <div className="h-full w-1/3 animate-[loading_1s_ease-in-out_infinite] bg-lamp" />
        </div>
      )}
      <Header />
      <main id="content" key={pathname} className={`flex flex-1 flex-col pt-[4.5rem] ${me ? 'pb-20 md:pb-0' : ''}`}>
        <Outlet />
      </main>
      <ScrollRestoration />
      {!landing && !theatre && <Footer />}
    </div>
  );
}
