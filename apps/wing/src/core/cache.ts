// What the app knows about the desk: address → value, filled by reads and kept current by the desk's notifications.
// It is the app's only desk state (docs/wing-spec.md, "What the app reads from the desk").

import type { OscMessage } from "@synth-editors/osc";
import { valueOf, type DeskValue } from "./value";

export type { DeskValue } from "./value";
export type CacheListener = (address: string, value: DeskValue) => void;

export class DeskCache {
  private readonly values = new Map<string, DeskValue>();
  private readonly listeners = new Set<CacheListener>();

  get(address: string): DeskValue | undefined {
    return this.values.get(address);
  }

  get size(): number {
    return this.values.size;
  }

  set(address: string, value: DeskValue): void {
    if (this.values.get(address) === value) return;
    this.values.set(address, value);
    for (const l of this.listeners) l(address, value);
  }

  // A value message from the desk (a read's answer or a notification; value.ts). Anything else (the desk's identity,
  // blobs) is left alone. Returns whether it was taken.
  take(message: OscMessage): boolean {
    const value = valueOf(message);
    if (value === undefined) return false;
    this.set(message.address, value);
    return true;
  }

  onChange(listener: CacheListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  clear(): void {
    this.values.clear();
  }

  entries(): [string, DeskValue][] {
    return [...this.values];
  }
}
