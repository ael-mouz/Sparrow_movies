/**
 * The Gloam mark: a G drawn as the last arc of light at dusk,
 * its crossbar a projector beam opening toward the screen.
 */
export function Logo({ className = 'size-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="gloam-beam" x1="0" x2="1">
          <stop offset="0" stopColor="#e8c17f" />
          <stop offset="1" stopColor="#d9a95b" stopOpacity="0.35" />
        </linearGradient>
      </defs>
      <path d="M23.1 7.6A11 11 0 1 0 27 16" fill="none" stroke="#d9a95b" strokeWidth="4.2" strokeLinecap="round" />
      <path d="M15.2 16 28.6 12.6v6.8Z" fill="url(#gloam-beam)" />
      <circle cx="15.6" cy="16" r="2.1" fill="#efe4d2" />
    </svg>
  );
}

/** The mark with the name beside it. */
export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <Logo className="size-8" />
      <span className="font-display text-2xl font-extrabold tracking-wide text-paper max-[379px]:sr-only">Gloam</span>
    </span>
  );
}
