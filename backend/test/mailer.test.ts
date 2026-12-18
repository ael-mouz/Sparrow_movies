import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';
import { resendMailer } from '../src/mail/mailer.js';

const env = loadEnv({ SESSION_SECRET: 'x'.repeat(32), MAIL_FROM: 'Gloam <a@b.dev>' });

describe('resendMailer', () => {
  it('posts the mail to the Resend API with the key', async () => {
    const calls: [string, RequestInit][] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push([url, init]);
      return new Response('{"id":"1"}', { status: 200 });
    }) as unknown as typeof fetch;
    await resendMailer(env, 're_test', fake).send({ to: 'u@example.com', subject: 'Hi', text: 't', html: '<p>t</p>' });
    expect(calls[0]![0]).toBe('https://api.resend.com/emails');
    expect((calls[0]![1].headers as Record<string, string>).Authorization).toBe('Bearer re_test');
    expect(JSON.parse(String(calls[0]![1].body))).toMatchObject({ from: 'Gloam <a@b.dev>', to: ['u@example.com'], subject: 'Hi' });
  });

  it('throws when Resend refuses the mail', async () => {
    const fake = (async () => new Response('bad', { status: 422 })) as unknown as typeof fetch;
    await expect(resendMailer(env, 're_test', fake).send({ to: 'u@example.com', subject: 'Hi', text: 't', html: 't' })).rejects.toThrow('422');
  });
});
