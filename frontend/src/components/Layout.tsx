import { Outlet, ScrollRestoration, useLocation, useNavigation } from 'react-router';
import hall from '../assets/cinema-hall.webp';
import { Footer } from './Footer';
import { Header } from './Header';

export function Layout() {
  const navigation = useNavigation();
  const { pathname } = useLocation();
  return (
    <div className="relative flex min-h-dvh flex-col">
      <div
        aria-hidden="true"
        className="fixed inset-0 -z-10 bg-cover bg-center"
        style={{ backgroundImage: `linear-gradient(to bottom, rgb(11 10 16 / 0.35), rgb(11 10 16 / 0.9)), url(${hall})` }}
      />
      {navigation.state !== 'idle' && (
        <div role="progressbar" aria-label="Loading" className="fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden">
          <div className="h-full w-1/3 animate-[loading_1s_ease-in-out_infinite] bg-gradient-to-r from-curtain-light via-gold to-screen" />
        </div>
      )}
      <Header />
      <main key={pathname} className="flex flex-1 animate-[page-in_.25s_ease-out] flex-col px-4 sm:px-8">
        <Outlet />
      </main>
      <ScrollRestoration />
      <Footer />
    </div>
  );
}
