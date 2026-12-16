// Promises waiting on something the desk will send, by the hash it will arrive under, each with a timeout.

import { DeskTimeout } from "../link";

interface Waiter<T> {
  resolve: (value: T) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class Waiters<T> {
  private readonly waiting = new Map<number, Waiter<T>[]>();
  private readonly timeoutMs: number;

  constructor(timeoutMs: number) {
    this.timeoutMs = timeoutMs;
  }

  has(key: number): boolean {
    return this.waiting.has(key);
  }

  // `what` names the thing waited for, for the timeout's message.
  wait(key: number, what: string): Promise<T> {
    return new Promise((resolve, reject) => {
      const waiter: Waiter<T> = { resolve, reject, timer: setTimeout(() => this.expire(key, waiter, what), this.timeoutMs) };
      this.waiting.set(key, [...(this.waiting.get(key) ?? []), waiter]);
    });
  }

  settle(key: number, value: T): void {
    for (const w of this.take(key)) w.resolve(value);
  }

  failAll(error: Error): void {
    for (const key of [...this.waiting.keys()]) for (const w of this.take(key)) w.reject(error);
  }

  private take(key: number): Waiter<T>[] {
    const waiters = this.waiting.get(key) ?? [];
    this.waiting.delete(key);
    for (const w of waiters) clearTimeout(w.timer);
    return waiters;
  }

  private expire(key: number, waiter: Waiter<T>, what: string): void {
    const rest = (this.waiting.get(key) ?? []).filter((w) => w !== waiter);
    if (rest.length) this.waiting.set(key, rest);
    else this.waiting.delete(key);
    waiter.reject(new DeskTimeout(what));
  }
}
