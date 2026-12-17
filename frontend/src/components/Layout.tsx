import { Outlet, ScrollRestoration, useLocation, useNavigation } from 'react-router';
import { Footer } from './Footer';
import { Header } from './Header';

export function Layout() {
  const navigation = useNavigation();
  const { pathname } = useLocation();
  return (
    <div className="grain relative flex min-h-dvh flex-col">
      {navigation.state !== 'idle' && (
        <div role="progressbar" aria-label="Loading" className="fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden">
          <div className="h-full w-1/3 animate-[loading_1s_ease-in-out_infinite] bg-lamp" />
        </div>
      )}
      <Header />
      <main key={pathname} className="flex flex-1 animate-[page-in_.3s_ease-out] flex-col">
        <Outlet />
      </main>
      <ScrollRestoration />
      <Footer />
    </div>
  );
}
