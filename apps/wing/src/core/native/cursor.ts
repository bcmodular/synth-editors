// Reading big-endian numbers and text from bytes, a step at a time, and writing them. Reading past the end throws
// Incomplete, so a caller with a stream can wait for more. No imports, so the fake desk can load it under plain Node.

export class Incomplete extends Error {}

export class Cursor {
  at = 0;
  private readonly bytes: Uint8Array;
  private readonly view: DataView;

  constructor(bytes: ArrayLike<number>) {
    this.bytes = Uint8Array.from(bytes);
    this.view = new DataView(this.bytes.buffer);
  }

  get left(): number {
    return this.bytes.length - this.at;
  }

  // Everything not yet read.
  rest(): number[] {
    return Array.from(this.bytes.subarray(this.at));
  }

  take(length: number): number[] {
    const start = this.step(length);
    return Array.from(this.bytes.subarray(start, start + length));
  }

  text(length: number): string {
    const start = this.step(length);
    return new TextDecoder().decode(this.bytes.subarray(start, start + length));
  }

  u8 = () => this.view.getUint8(this.step(1));
  u16 = () => this.view.getUint16(this.step(2));
  i16 = () => this.view.getInt16(this.step(2));
  u32 = () => this.view.getUint32(this.step(4));
  i32 = () => this.view.getInt32(this.step(4));
  f32 = () => this.view.getFloat32(this.step(4));

  private step(size: number): number {
    const was = this.at;
    if (was + size > this.bytes.length) throw new Incomplete();
    this.at += size;
    return was;
  }
}

// Bytes being written: each call adds to the end and returns the writer, to chain.
export class Writer {
  readonly bytes: number[] = [];

  u8(n: number): this {
    this.bytes.push(n & 255);
    return this;
  }

  u16(n: number): this {
    return this.u8(n >> 8).u8(n);
  }

  u32(n: number): this {
    return this.u16(n >>> 16).u16(n);
  }

  f32(n: number): this {
    const view = new DataView(new ArrayBuffer(4));
    view.setFloat32(0, n);
    return this.u32(view.getUint32(0));
  }

  raw(bytes: ArrayLike<number>): this {
    this.bytes.push(...Array.from(bytes));
    return this;
  }
}

export const utf8 = (text: string): number[] => [...new TextEncoder().encode(text)];
