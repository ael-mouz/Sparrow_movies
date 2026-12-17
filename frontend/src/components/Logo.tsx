/** A projector lamp: one warm disc throwing a beam. */
export function Logo({ className = 'size-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="beam" x1="0" x2="1">
          <stop offset="0" stopColor="#ffb547" stopOpacity="0.9" />
          <stop offset="1" stopColor="#ffb547" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d="M11 16 31 5v22Z" fill="url(#beam)" />
      <circle cx="10" cy="16" r="7.5" fill="#ffb547" />
      <circle cx="10" cy="16" r="3" fill="#130f18" />
    </svg>
  );
}
