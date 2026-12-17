export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details?: { path: (string | number)[]; message: string }[],
  ) {
    super(message);
  }
}

interface ErrorBody {
  error?: string;
  details?: ApiError['details'];
}

/**
 * Fetch wrapper for our own API: same-origin cookies, JSON, typed errors.
 * `X-Soft-Errors` asks the server to report errors with a 200 and an `X-Error-Status` header,
 * so expected failures (wrong password, not logged in) never show up as console errors.
 */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const isForm = init.body instanceof FormData;
  const res = await fetch(`/api${path}`, {
    credentials: 'include',
    ...init,
    headers: { 'X-Soft-Errors': '1', ...(isForm ? {} : { 'content-type': 'application/json' }), ...init.headers },
  });
  const body: unknown = res.status === 204 ? null : await res.json().catch(() => null);
  const softStatus = Number(res.headers.get('X-Error-Status') ?? 0);
  if (!res.ok || softStatus) {
    const b = (body ?? {}) as ErrorBody;
    throw new ApiError(softStatus || res.status, b.error ?? res.statusText, b.details);
  }
  return body as T;
}

/** URL for media the API serves (video, subtitles): straight from the API origin when it has its own. */
export const mediaUrl = (path: string) => `${import.meta.env.VITE_API_URL ?? ''}${path}`;
