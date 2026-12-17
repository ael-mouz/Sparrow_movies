import { Armchair, MessageCircle, Ticket } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate } from 'react-router';
import hall from '../assets/cinema-hall.webp';
import { useMe } from '../auth/useAuth';

export function HomePage() {
  const { t } = useTranslation();
  const me = useMe();
  if (me.data) return <Navigate to="/library" replace />;

  const points = [
    { icon: Armchair, title: t('home.p1'), text: t('home.p1Text') },
    { icon: Ticket, title: t('home.p2'), text: t('home.p2Text') },
    { icon: MessageCircle, title: t('home.p3'), text: t('home.p3Text') },
  ];
  return (
    <>
      <section className="relative -mt-16 flex min-h-[92dvh] items-end overflow-hidden">
        <img src={hall} alt="" className="absolute inset-0 size-full animate-[lamp-on_1.6s_var(--ease-out-soft)_both] object-cover" />
        <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(to_top,var(--color-night)_6%,rgb(19_15_24/0.6)_50%,rgb(19_15_24/0.35))]" />
        <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(to_right,rgb(19_15_24/0.9),transparent_70%)]" />
        <div className="relative mx-auto w-full max-w-[90rem] px-5 pb-20 sm:px-10 sm:pb-28">
          <div className="max-w-3xl animate-[rise_.8s_.4s_var(--ease-out-soft)_both]">
            <h1 className="font-display text-6xl font-extrabold leading-[0.92] sm:text-8xl">{t('home.title')}</h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-paper/80">{t('home.subtitle')}</p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Link to="/register" className="btn btn-lamp h-12 px-7 text-base">{t('home.cta')}</Link>
              <Link to="/login" className="btn btn-soft h-12 px-7 text-base backdrop-blur">{t('nav.login')}</Link>
            </div>
          </div>
        </div>
      </section>
      <section className="mx-auto grid w-full max-w-[90rem] gap-10 px-5 py-16 sm:grid-cols-3 sm:px-10">
        {points.map(({ icon: Icon, title, text }) => (
          <div key={title}>
            <Icon aria-hidden="true" className="size-7 text-lamp" />
            <h2 className="mt-4 font-display text-xl font-bold">{title}</h2>
            <p className="mt-2 leading-relaxed text-haze">{text}</p>
          </div>
        ))}
      </section>
    </>
  );
}
