// Mirrors the server rules so users get instant feedback; the server checks everything again.
export type Errors = Partial<Record<string, string>>;

const NAME = /^[\p{L}\p{M}' -]{1,50}$/u;
const USERNAME = /^[A-Za-z0-9_.-]{3,30}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const rules = {
  email: (v: string) => (EMAIL.test(v) && v.length <= 254 ? undefined : 'validation.email'),
  username: (v: string) => (USERNAME.test(v) ? undefined : 'validation.username'),
  name: (v: string) => (NAME.test(v.trim()) ? undefined : 'validation.name'),
  password: (v: string) =>
    v.length >= 8 && v.length <= 128 && /[a-z]/i.test(v) && /\d/.test(v) ? undefined : 'validation.password',
  required: (v: string) => (v.trim() ? undefined : 'validation.required'),
};

export function check(values: Record<string, string>, spec: Record<string, (v: string) => string | undefined>): Errors {
  const errors: Errors = {};
  for (const [field, rule] of Object.entries(spec)) {
    const err = rule(values[field] ?? '');
    if (err) errors[field] = err;
  }
  return errors;
}
