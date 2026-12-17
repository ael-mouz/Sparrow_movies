import express from 'express';
import sharp from 'sharp';
import request from 'supertest';
import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { imageRoutes, imageUrl } from '../src/images/proxy.js';

describe('image proxy', () => {
  it('only rewrites covers from known hosts', () => {
    expect(imageUrl('https://archive.org/services/img/x')).toBe('/api/img?u=https%3A%2F%2Farchive.org%2Fservices%2Fimg%2Fx');
    expect(imageUrl('https://evil.example/x.png')).toBeNull();
    expect(imageUrl('http://archive.org/x')).toBeNull();
    expect(imageUrl('https://image.tmdb.org/t/p/w1280/b.jpg', 1280)).toBe('/api/img?u=https%3A%2F%2Fimage.tmdb.org%2Ft%2Fp%2Fw1280%2Fb.jpg&w=1280');
  });

  it('resizes backdrops wider than posters', async () => {
    const png = await sharp({ create: { width: 1600, height: 900, channels: 3, background: '#223344' } }).png().toBuffer();
    const fake = (async () => new Response(png, { headers: { 'content-type': 'image/png' } })) as typeof fetch;
    const app = express().use('/api', imageRoutes(await mkdtemp(path.join(os.tmpdir(), 'img-')), fake));
    const wide = await request(app).get('/api/img').query({ u: 'https://archive.org/services/img/w', w: '1280' }).buffer(true);
    expect((await sharp(wide.body as Buffer).metadata()).width).toBe(1280);
    const narrow = await request(app).get('/api/img').query({ u: 'https://archive.org/services/img/w', w: '9999' }).buffer(true);
    expect((await sharp(narrow.body as Buffer).metadata()).width).toBe(500);
  });

  it('re-encodes and caches images, and answers a placeholder (never an error) otherwise', async () => {
    const png = await sharp({ create: { width: 30, height: 45, channels: 3, background: '#123456' } }).png().toBuffer();
    let calls = 0;
    const fake = (async (u: URL | string) => {
      calls++;
      return String(u).includes('missing') ? new Response('nope', { status: 404 }) : new Response(png);
    }) as typeof fetch;
    const app = express().use('/api', imageRoutes(await mkdtemp(path.join(os.tmpdir(), 'img-')), fake));

    const ok = await request(app).get('/api/img').query({ u: 'https://archive.org/services/img/a' });
    expect(ok.status).toBe(200);
    expect(ok.headers['content-type']).toBe('image/webp');
    await request(app).get('/api/img').query({ u: 'https://archive.org/services/img/a' });
    expect(calls).toBe(1);

    for (const u of ['https://archive.org/missing', 'https://evil.example/x', 'not a url', 'http://169.254.169.254/']) {
      const res = await request(app).get('/api/img').query({ u });
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/image\/svg\+xml/);
    }
  });
});
