/** Only same-site paths: blocks open redirects like ?next=//evil.example */
export function safeNext(next: string | null) {
  return next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') ? next : '/library';
}
