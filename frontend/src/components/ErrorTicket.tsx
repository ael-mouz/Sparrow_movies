import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

/** Barcode bars drawn from a short code, the same way the room tickets draw theirs. */
function Bars({ code }: { code: string }) {
  let h = 2166136261;
  const bars: number[] = [];
  for (let i = 0; i < 40; i++) {
    h = Math.imul(h ^ code.charCodeAt(i % code.length), 16777619) >>> 0;
    bars.push(1 + (h % 3));
  }
  let x = 0;
  return (
    <svg viewBox="0 0 120 32" preserveAspectRatio="none" aria-hidden="true" className="h-8 w-full">
      {bars.map((w, i) => {
        const r = i % 2 === 0 ? <rect key={i} x={x} y={0} width={w} height={32} className="fill-night" /> : null;
        x += w + (i % 2 ? 1 : 0);
        return r;
      })}
    </svg>
  );
}

/**
 * An error shown as a torn cinema ticket: the code sits on the stub where the seat would be,
 * the reason is printed on the ticket, and the way out is underneath.
 */
export function ErrorTicket({ code, label, title, body, children }: {
  code: string;
  label: string;
  title: string;
  body: string;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <section className="mx-auto flex w-full max-w-2xl flex-col items-center gap-8 px-5 py-16 text-center sm:py-24">
      <div className="w-full [perspective:1100px]">
        <div className="relative flex w-full -rotate-2 flex-col overflow-hidden rounded-2xl bg-[linear-gradient(135deg,#f4e7cf,#e8d4b0)] text-left text-night shadow-2xl shadow-black/60 sm:flex-row">
          <div className="flex min-w-0 flex-1 flex-col gap-4 p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <p className="text-xs font-semibold opacity-60">Gloam · {label}</p>
              <p className="rounded-full bg-velvet px-2.5 py-0.5 text-xs font-semibold text-paper">{t('errors.void')}</p>
            </div>
            <h1 className="font-display text-2xl font-bold leading-tight text-balance sm:text-3xl">{title}</h1>
            <p className="text-sm leading-relaxed opacity-75">{body}</p>
            <Bars code={`${code}${label}`} />
          </div>
          {/* the stub, torn off along the perforation */}
          <div className="relative flex shrink-0 flex-row items-center justify-center gap-3 border-t-2 border-dashed border-night/25 bg-lamp/85 p-4 sm:w-[30%] sm:flex-col sm:gap-1 sm:border-l-2 sm:border-t-0">
            <p className="text-xs font-semibold opacity-70">{t('errors.stub')}</p>
            <p className="font-display text-5xl font-extrabold leading-none tabular-nums sm:text-6xl">{code}</p>
            <span aria-hidden="true" className="absolute -left-2 -top-2 size-4 rounded-full bg-night" />
            <span aria-hidden="true" className="absolute -right-2 -top-2 size-4 rounded-full bg-night sm:-bottom-2 sm:-left-2 sm:right-auto sm:top-auto" />
          </div>
        </div>
      </div>
      {children && <div className="flex flex-wrap justify-center gap-3">{children}</div>}
    </section>
  );
}
