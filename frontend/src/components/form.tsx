import type { InputHTMLAttributes, ReactNode } from 'react';

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  name: string;
  error?: string;
}

export function Field({ label, name, error, ...input }: FieldProps) {
  const id = `f-${name}`;
  return (
    <div className="flex min-w-0 flex-col gap-1 text-left">
      <label htmlFor={id} className="text-sm text-white/80">
        {label}
      </label>
      <input
        id={id}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : undefined}
        className="w-full min-w-0 rounded-xl border border-white/20 bg-black/30 px-4 py-2.5 placeholder:text-white/40 focus:border-screen focus:outline-none aria-[invalid]:border-curtain-light"
        {...input}
      />
      {error && (
        <p id={`${id}-err`} className="text-xs text-pink-300">
          {error}
        </p>
      )}
    </div>
  );
}

export function FormCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="glass mx-auto my-8 w-full max-w-md p-6 sm:p-8">
      <h1 className="mb-6 text-center text-2xl font-semibold">{title}</h1>
      {children}
    </section>
  );
}

export function SubmitButton({ children, busy }: { children: ReactNode; busy?: boolean }) {
  return (
    <button
      type="submit"
      disabled={busy}
      className="w-full rounded-full bg-curtain px-6 py-3 font-medium shadow-lg shadow-curtain/30 hover:bg-curtain-light disabled:opacity-60"
    >
      {children}
    </button>
  );
}

export function Alert({ children, tone = 'error' }: { children: ReactNode; tone?: 'error' | 'ok' }) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={`rounded-xl px-4 py-3 text-sm ${tone === 'error' ? 'bg-curtain/30 text-pink-100' : 'bg-screen/20 text-teal-100'}`}
    >
      {children}
    </p>
  );
}
