import { createHash } from 'node:crypto';
import path from 'node:path';
import { decode, type BValue } from './bencode.js';

export interface TorrentFile {
  /** relative path inside the torrent, '/' separated, already sanitized */
  path: string;
  length: number;
  /** byte offset of this file inside the concatenated torrent data */
  offset: number;
}

export interface Metainfo {
  infoHash: Buffer;
  name: string;
  pieceLength: number;
  pieces: Buffer[];
  length: number;
  files: TorrentFile[];
  trackers: string[];
  webSeeds: string[];
}

const dict = (v: BValue | undefined): Record<string, BValue> | undefined =>
  v && typeof v === 'object' && !Buffer.isBuffer(v) && !Array.isArray(v) ? v : undefined;
const str = (v: BValue | undefined) => (Buffer.isBuffer(v) ? v.toString('utf8') : undefined);
const int = (v: BValue | undefined) => (typeof v === 'number' ? v : undefined);

/** Refuses path segments that could escape the download directory. */
function safeSegment(seg: string): string {
  // eslint-disable-next-line no-control-regex -- control characters are exactly what we strip
  const clean = seg.replace(/[\u0000-\u001f<>:"\\|?*]/g, '_').trim();
  if (!clean || clean === '.' || clean === '..') throw new Error('torrent: unsafe file path');
  return clean;
}

export function parseTorrent(buf: Buffer): Metainfo {
  const { value, raw } = decode(buf);
  const root = dict(value);
  const info = dict(root?.info);
  const rawInfo = raw('info');
  if (!root || !info || !rawInfo) throw new Error('torrent: missing info dictionary');

  const name = safeSegment(str(info['name.utf-8']) ?? str(info.name) ?? 'torrent');
  const pieceLength = int(info['piece length']);
  const piecesBuf = info.pieces;
  if (!pieceLength || pieceLength <= 0 || !Buffer.isBuffer(piecesBuf) || piecesBuf.length % 20 !== 0) {
    throw new Error('torrent: bad piece data');
  }
  const pieces: Buffer[] = [];
  for (let i = 0; i < piecesBuf.length; i += 20) pieces.push(piecesBuf.subarray(i, i + 20));

  const files: TorrentFile[] = [];
  let offset = 0;
  const list = info.files;
  if (Array.isArray(list)) {
    for (const f of list) {
      const fd = dict(f);
      const length = int(fd?.length);
      const parts = fd?.['path.utf-8'] ?? fd?.path;
      if (length === undefined || length < 0 || !Array.isArray(parts) || parts.length === 0) throw new Error('torrent: bad file entry');
      const rel = [name, ...parts.map((p) => safeSegment(str(p) ?? ''))].join('/');
      files.push({ path: path.posix.normalize(rel), length, offset });
      offset += length;
    }
  } else {
    const length = int(info.length);
    if (length === undefined || length < 0) throw new Error('torrent: missing length');
    files.push({ path: name, length, offset: 0 });
    offset = length;
  }
  if (Math.ceil(offset / pieceLength) !== pieces.length) throw new Error('torrent: piece count does not match size');

  const trackers = new Set<string>();
  const announce = str(root.announce);
  if (announce) trackers.add(announce);
  if (Array.isArray(root['announce-list'])) {
    for (const tier of root['announce-list']) if (Array.isArray(tier)) for (const t of tier) { const u = str(t); if (u) trackers.add(u); }
  }
  const urlList = root['url-list'];
  const webSeeds = (Array.isArray(urlList) ? urlList.map(str) : [str(urlList)]).filter((u): u is string => !!u && /^https?:\/\//.test(u));

  return {
    infoHash: createHash('sha1').update(rawInfo).digest(),
    name,
    pieceLength,
    pieces,
    length: offset,
    files,
    trackers: [...trackers].filter((t) => /^(https?|udp):\/\//.test(t)),
    webSeeds,
  };
}

export const VIDEO_EXT = /\.(mp4|m4v|webm|mkv|avi|mov|ogv|ogg|mpe?g|wmv|flv)$/i;

/** The file to play: the largest video in the torrent. */
/**
 * The film itself. A file browsers play as is (mp4, m4v, webm) wins over a bigger one that would
 * need transcoding: archive.org items carry both, and their originals are often several GB.
 */
export function mainVideo(meta: Metainfo): TorrentFile | undefined {
  const videos = meta.files.filter((f) => VIDEO_EXT.test(f.path)).sort((a, b) => b.length - a.length);
  return videos.find((f) => /\.(mp4|m4v|webm)$/i.test(f.path)) ?? videos[0];
}
