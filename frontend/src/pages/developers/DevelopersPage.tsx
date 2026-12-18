import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useMe } from '../../auth/useAuth';
import { ApiClients } from '../profile/ApiClients';
import { GROUPS, STATUSES, type Endpoint, type Method } from './content';

const ORIGIN = typeof window !== 'undefined' ? window.location.origin : 'https://gloam-cinema.vercel.app';
const BASE = `${ORIGIN}/api/v1`;

const METHOD_TONE: Record<Method, string> = {
  GET: 'bg-mint/15 text-mint',
  POST: 'bg-lamp/15 text-lamp',
  PATCH: 'bg-paper/10 text-paper',
  DELETE: 'bg-velvet/25 text-[#f0a3a0]',
};

function Code({ children, label }: { children: string; label?: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard?.writeText(children).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    });
  };
  return (
    <div className="relative mt-3 min-w-0 overflow-hidden rounded-xl bg-black/40 ring-1 ring-line">
      {label && <p className="border-b border-line px-4 py-2 text-xs text-haze">{label}</p>}
      <pre className="overflow-x-auto p-4 pr-14 font-mono text-[13px] leading-relaxed text-paper/90">
        <code>{children}</code>
      </pre>
      <button
        type="button"
        onClick={copy}
        aria-label={copied ? t('dev.copied') : t('dev.copy')}
        className="absolute right-2 top-2 grid size-9 place-items-center rounded-lg text-haze transition-colors hover:bg-paper/10 hover:text-paper"
      >
        {copied ? <Check aria-hidden="true" className="size-4 text-mint" /> : <Copy aria-hidden="true" className="size-4" />}
      </button>
    </div>
  );
}

function EndpointRow({ e }: { e: Endpoint }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage === 'fr' ? 'fr' : 'en';
  return (
    <li className="border-t border-line py-6 first:border-t-0 first:pt-2">
      <div className="flex flex-wrap items-center gap-3">
        <span className={`rounded-md px-2 py-1 font-mono text-xs font-bold ${METHOD_TONE[e.method]}`}>{e.method}</span>
        <code className="font-mono text-[15px] text-paper">{e.path}</code>
        <span className="text-xs text-haze">{t(`dev.auth.${e.auth}`)}</span>
      </div>
      <p className="mt-2 max-w-[62ch] text-haze">{e.summary[lang]}</p>
      {e.body && <Code label={t('dev.body')}>{e.body}</Code>}
      {e.response && <Code label={t('dev.response')}>{e.response}</Code>}
    </li>
  );
}

/** The public REST API: what it offers, how to get a token, and the credentials to do it with. */
export function DevelopersPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage === 'fr' ? 'fr' : 'en';
  const me = useMe();
  const nav = [
    { id: 'start', label: t('dev.nav.start') },
    { id: 'keys', label: t('dev.nav.keys') },
    ...GROUPS.map((g) => ({ id: g.id, label: g.title[lang] })),
    { id: 'errors', label: t('dev.nav.errors') },
  ];

  return (
    <div className="wrap pb-20 pt-10">
      <h1 className="text-5xl sm:text-6xl">{t('dev.title')}</h1>
      <p className="mt-4 max-w-[60ch] text-lg text-haze">{t('dev.lead')}</p>
      <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-2 text-sm">
        <div><dt className="inline text-haze">{t('dev.baseUrl')} </dt><dd className="inline font-mono">{BASE}</dd></div>
        <div><dt className="inline text-haze">{t('dev.format')} </dt><dd className="inline">JSON</dd></div>
        <div><dt className="inline text-haze">{t('dev.limit')} </dt><dd className="inline">{t('dev.limitValue')}</dd></div>
      </dl>

      <div className="mt-12 grid gap-10 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-14">
        <nav aria-label={t('dev.contents')} className="-mx-5 overflow-x-auto px-5 lg:mx-0 lg:overflow-visible lg:px-0">
          <ul className="flex gap-2 lg:sticky lg:top-24 lg:flex-col lg:gap-1">
            {nav.map((n) => (
              <li key={n.id} className="shrink-0">
                <a href={`#${n.id}`} className="block rounded-lg px-3 py-2 text-sm text-haze transition-colors hover:bg-paper/5 hover:text-paper">
                  {n.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex min-w-0 flex-col gap-16">
          <section id="start" className="scroll-mt-24">
            <h2 className="text-3xl">{t('dev.nav.start')}</h2>
            <ol className="mt-5 flex max-w-[62ch] list-decimal flex-col gap-2 pl-5 text-haze marker:text-lamp">
              <li>{t('dev.step1')}</li>
              <li>{t('dev.step2')}</li>
              <li>{t('dev.step3')}</li>
            </ol>
            <Code label={t('dev.tokenLabel')}>{`curl -X POST ${BASE}/oauth/token \\
  -d grant_type=client_credentials \\
  -d client_id=YOUR_CLIENT_ID \\
  -d client_secret=YOUR_CLIENT_SECRET

# {"access_token":"eyJ…","token_type":"Bearer","expires_in":3600}`}</Code>
            <Code label={t('dev.callLabel')}>{`curl ${BASE}/movies/FILM_ID \\
  -H "Authorization: Bearer eyJ…"`}</Code>
            <p className="mt-4 max-w-[62ch] text-sm text-haze">{t('dev.stateless')}</p>
          </section>

          <section id="keys" className="scroll-mt-24">
            <h2 className="text-3xl">{t('dev.nav.keys')}</h2>
            {me.data ? (
              <ApiClients />
            ) : (
              <div className="mt-5 flex flex-wrap items-center gap-4 rounded-2xl bg-dusk p-6 ring-1 ring-line">
                <p className="text-haze">{t('dev.loginFirst')}</p>
                <Link to="/login?next=%2Fdevelopers%23keys" className="btn btn-lamp">{t('dev.login')}</Link>
              </div>
            )}
          </section>

          {GROUPS.map((g) => (
            <section key={g.id} id={g.id} className="scroll-mt-24">
              <h2 className="text-3xl">{g.title[lang]}</h2>
              <p className="mt-3 max-w-[62ch] text-haze">{g.lead[lang]}</p>
              <ul className="mt-4">
                {g.endpoints.map((e) => <EndpointRow key={`${e.method} ${e.path}`} e={e} />)}
              </ul>
            </section>
          ))}

          <section id="errors" className="scroll-mt-24">
            <h2 className="text-3xl">{t('dev.nav.errors')}</h2>
            <p className="mt-3 max-w-[62ch] text-haze">{t('dev.errorsLead')}</p>
            <Code>{`{ "error": "You can only update your own profile" }`}</Code>
            <table className="mt-6 w-full max-w-3xl text-left text-sm">
              <thead className="text-haze">
                <tr><th scope="col" className="w-20 pb-2 font-semibold">{t('dev.status')}</th><th scope="col" className="pb-2 font-semibold">{t('dev.meaning')}</th></tr>
              </thead>
              <tbody>
                {STATUSES.map((s) => (
                  <tr key={s.code} className="border-t border-line">
                    <td className="py-3 font-mono">{s.code}</td>
                    <td className="py-3 text-haze">{s.text[lang]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      </div>
    </div>
  );
}
