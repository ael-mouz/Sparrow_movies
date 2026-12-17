import { lookup } from 'node:dns/promises';
import net from 'node:net';

const MAX_BYTES = 2 * 1024 * 1024;

function privateAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number) as [number, number];
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224;
  }
  const v6 = ip.toLowerCase();
  return v6 === '::1' || v6 === '::' || v6.startsWith('fc') || v6.startsWith('fd') || v6.startsWith('fe80') || v6.startsWith('::ffff:');
}

/**
 * Downloads an image a user points to (profile picture URL in the public API) without
 * letting them reach internal services: https only, public addresses only, no redirects, 2 MB max.
 */
export async function fetchPublicImage(raw: string): Promise<Buffer> {
  const url = new URL(raw);
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Use a public https URL');
  const addresses = await lookup(url.hostname, { all: true });
  if (addresses.length === 0 || addresses.some((a) => privateAddress(a.address))) throw new Error('This address is not allowed');
  const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`The image URL answered ${res.status}`);
  if (Number(res.headers.get('content-length') ?? 0) > MAX_BYTES) throw new Error('Image is larger than 2 MB');
  const body = Buffer.from(await res.arrayBuffer());
  if (body.length > MAX_BYTES) throw new Error('Image is larger than 2 MB');
  return body;
}
