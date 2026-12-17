import { Outlet } from 'react-router';
import hall from '../assets/cinema-hall.webp';
import { Footer } from './Footer';
import { Header } from './Header';

export function Layout() {
  return (
    <div className="relative flex min-h-dvh flex-col">
      <div
        aria-hidden="true"
        className="fixed inset-0 -z-10 bg-cover bg-center"
        style={{ backgroundImage: `linear-gradient(to bottom, rgb(11 10 16 / 0.35), rgb(11 10 16 / 0.9)), url(${hall})` }}
      />
      <Header />
      <main className="flex flex-1 flex-col px-4 sm:px-8">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}
