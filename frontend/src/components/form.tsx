import type { InputHTMLAttributes, ReactNode } from 'react';
import { Logo } from './Logo';

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  name: string;
  error?: string;
}

export function Field({ label, name, error, ...input }: FieldProps) {
  const id = `f-${name}`;
  return (
    <div className="flex min-w-0 flex-col gap-1.5 text-left">
      <label htmlFor={id} className="text-sm font-semibold text-paper/85">
        {label}
      </label>
      <input
        id={id}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : undefined}
        className="field"
        {...input}
      />
      {error && (
        <p id={`${id}-err`} className="text-[0.8125rem] text-[#ff9db6]">
          {error}
        </p>
      )}
    </div>
  );
}

/** Sign-in style pages: one calm panel in the dark, the lamp above it. */
export function FormCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="relative mx-auto my-10 w-full max-w-md px-5">
      <div aria-hidden="true" className="pointer-events-none absolute -top-24 left-1/2 h-72 w-[34rem] -translate-x-1/2 bg-[radial-gradient(closest-side,rgb(255_181_71/0.16),transparent)]" />
      <div className="relative panel p-7 sm:p-9">
        <Logo className="mb-6 size-10" />
        <h1 className="mb-7 font-display text-3xl font-bold">{title}</h1>
        {children}
      </div>
    </section>
  );
}

export function SubmitButton({ children, busy }: { children: ReactNode; busy?: boolean }) {
  return (
    <button type="submit" disabled={busy} className="btn btn-lamp mt-1 h-12 w-full text-base">
      {busy && <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-night/30 border-t-night" />}
      {children}
    </button>
  );
}

export function Alert({ children, tone = 'error' }: { children: ReactNode; tone?: 'error' | 'ok' }) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={`rounded-xl px-4 py-3 text-sm ${tone === 'error' ? 'bg-velvet/20 text-[#ffc2d1]' : 'bg-mint/15 text-mint'}`}
    >
      {children}
    </p>
  );
}
