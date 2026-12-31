// What the app knows about the desk: address → value, filled by reads and kept current by the desk's notifications.
// It is the app's only desk state (docs/wing-spec.md, "What the app reads from the desk").

import type { DeskValue } from "./value";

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
