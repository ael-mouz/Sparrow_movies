export class Bitfield {
  readonly bytes: Buffer;
  constructor(
    readonly length: number,
    bytes?: Buffer,
  ) {
    this.bytes = Buffer.alloc(Math.ceil(length / 8));
    bytes?.copy(this.bytes, 0, 0, this.bytes.length);
  }
  get(i: number): boolean {
    return ((this.bytes[i >> 3] ?? 0) & (0x80 >> (i & 7))) !== 0;
  }
  set(i: number): void {
    if (i >= 0 && i < this.length) this.bytes[i >> 3]! |= 0x80 >> (i & 7);
  }
  count(): number {
    let n = 0;
    for (let i = 0; i < this.length; i++) if (this.get(i)) n++;
    return n;
  }
  full(): boolean {
    return this.count() === this.length;
  }
}
