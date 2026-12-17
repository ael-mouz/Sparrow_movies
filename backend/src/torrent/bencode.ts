/** Minimal bencode (BEP 3). Byte strings stay Buffers; callers decode text where they need it. */
export type BValue = number | Buffer | BValue[] | { [key: string]: BValue };

export function encode(value: BValue | string): Buffer {
  const out: Buffer[] = [];
  const walk = (v: BValue | string): void => {
    if (typeof v === 'number') {
      if (!Number.isInteger(v)) throw new Error('bencode: only integers');
      out.push(Buffer.from(`i${v}e`));
    } else if (typeof v === 'string') {
      walk(Buffer.from(v));
    } else if (Buffer.isBuffer(v)) {
      out.push(Buffer.from(`${v.length}:`), v);
    } else if (Array.isArray(v)) {
      out.push(Buffer.from('l'));
      v.forEach(walk);
      out.push(Buffer.from('e'));
    } else {
      out.push(Buffer.from('d'));
      for (const key of Object.keys(v).sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)))) {
        walk(Buffer.from(key));
        walk(v[key]!);
      }
      out.push(Buffer.from('e'));
    }
  };
  walk(value);
  return Buffer.concat(out);
}

export interface Decoded {
  value: BValue;
  /** byte range of every dictionary value by key path, used to hash the raw `info` dict */
  raw: (key: string) => Buffer | undefined;
}

export function decode(buf: Buffer): Decoded {
  let pos = 0;
  const ranges = new Map<string, [number, number]>();
  const MAX_DEPTH = 64;

  const fail = (msg: string): never => {
    throw new Error(`bencode: ${msg} at ${pos}`);
  };

  const readInt = (end: number): number => {
    const text = buf.toString('ascii', pos, end);
    if (!/^(0|-?[1-9]\d*)$/.test(text)) fail('bad integer');
    const n = Number(text);
    if (!Number.isSafeInteger(n)) fail('integer too large');
    pos = end + 1;
    return n;
  };

  const parse = (depth: number, path: string): BValue => {
    if (depth > MAX_DEPTH) fail('too deep');
    const c = buf[pos];
    if (c === undefined) return fail('unexpected end');
    if (c === 0x69) {
      pos++;
      const end = buf.indexOf(0x65, pos);
      if (end < 0) fail('unterminated integer');
      return readInt(end);
    }
    if (c === 0x6c) {
      pos++;
      const list: BValue[] = [];
      while (buf[pos] !== 0x65) {
        if (pos >= buf.length) fail('unterminated list');
        list.push(parse(depth + 1, ''));
      }
      pos++;
      return list;
    }
    if (c === 0x64) {
      pos++;
      const dict: { [key: string]: BValue } = Object.create(null);
      while (buf[pos] !== 0x65) {
        if (pos >= buf.length) fail('unterminated dict');
        const key = (parse(depth + 1, '') as Buffer).toString('utf8');
        const start = pos;
        const keyPath = path ? `${path}.${key}` : key;
        dict[key] = parse(depth + 1, keyPath);
        ranges.set(keyPath, [start, pos]);
      }
      pos++;
      return dict;
    }
    if (c >= 0x30 && c <= 0x39) {
      const colon = buf.indexOf(0x3a, pos);
      if (colon < 0) fail('bad string');
      const len = readInt(colon);
      if (len < 0 || pos + len > buf.length) fail('string out of range');
      const s = buf.subarray(pos, pos + len);
      pos += len;
      return s;
    }
    return fail('unexpected byte');
  };

  const value = parse(0, '');
  return {
    value,
    raw: (key) => {
      const r = ranges.get(key);
      return r ? buf.subarray(r[0], r[1]) : undefined;
    },
  };
}
