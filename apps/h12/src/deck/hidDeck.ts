// One AJAZZ deck over WebHID (core/deckProtocol.ts): opens it, wakes it, keeps it alive, sends key images (only the
// keys that changed, then one flush), and hands key presses on. Every report goes through one queue, in order. Once
// closed, or unplugged, it sends nothing more, and what fails on the way out isn't a problem: the deck has gone.

import { commandsFor, deckInfo, keyEvent, type DeckCommands, type DeckModelInfo } from "../core/deckProtocol";

const PING_MS = 8_000;

export interface DeckHandlers {
  press: (index: number) => void;
  problem: (text: string) => void;
}

export class HidDeck {
  readonly info: DeckModelInfo;
  private readonly c: DeckCommands;
  private queue: Promise<void> = Promise.resolve();
  private showing: Promise<void> = Promise.resolve(); // one show() at a time, so images go out in the order asked
  private shown = new Map<number, string>(); // key index → what its image shows now
  private timer: ReturnType<typeof setInterval> | undefined;
  private closed = false;
  private readonly onReport = (e: HIDInputReportEvent) => {
    const ev = keyEvent(new Uint8Array(e.data.buffer, e.data.byteOffset, e.data.byteLength));
    if (ev?.pressed) this.handlers.press(ev.index); // v1 decks send presses only, so act on the press
  };

  constructor(readonly device: HIDDevice, private readonly handlers: DeckHandlers) {
    this.info = deckInfo(device)!;
    this.c = commandsFor(this.info);
  }

  // A problem, unless the deck has gone (closed, or unplugged).
  private report(text: string) {
    if (!this.closed && this.device.opened) this.handlers.problem(text);
  }

  private send(reports: Uint8Array[]): Promise<void> {
    const run = async () => {
      if (this.closed) return;
      for (const r of reports) await this.device.sendReport(0, r as Uint8Array<ArrayBuffer>);
    };
    this.queue = this.queue.then(run).catch((e: unknown) => this.report(`The deck didn't take a report: ${String(e)}`));
    return this.queue;
  }

  async open(percent: number): Promise<void> {
    if (!this.device.opened) await this.device.open();
    this.device.addEventListener("inputreport", this.onReport);
    const c = this.c;
    await this.send([c.wake(), c.brightness(percent), c.clearAll(), c.flush()]);
    this.timer = setInterval(() => void this.send([c.ping()]), PING_MS);
  }

  setBrightness(percent: number): Promise<void> {
    return this.send([this.c.brightness(percent)]);
  }

  // Sends the keys whose `id` (what they show) changed, drawing each with `draw`, then flushes once.
  show(keys: { id: string }[], draw: (index: number) => Promise<Uint8Array>): Promise<void> {
    this.showing = this.showing.then(() => this.showNow(keys, draw))
      .catch((e: unknown) => this.report(`Couldn't draw the keys: ${String(e)}`));
    return this.showing;
  }

  private async showNow(keys: { id: string }[], draw: (index: number) => Promise<Uint8Array>): Promise<void> {
    const changed = keys.flatMap((k, i) => (this.shown.get(i) === k.id ? [] : [i]));
    if (changed.length === 0 || this.closed) return;
    const images = await Promise.all(changed.map(draw));
    changed.forEach((i) => this.shown.set(i, keys[i]!.id));
    await this.send([...changed.flatMap((index, n) => this.c.image(index, images[n]!)), this.c.flush()]);
  }

  // Blanks the deck as the app quits (electron/main.cjs asks, through window.__h12BlankDeck): every key and the
  // strip cleared, brightness 0, asleep, and no more keep-alive. The next open wakes it and sets the brightness again.
  async blank(): Promise<void> {
    clearInterval(this.timer);
    if (!this.device.opened) return; // unplugged
    const c = this.c;
    await this.send([c.clearAll(), c.flush(), c.brightness(0), c.sleep()]);
  }

  // Stops the keep-alive and anything still queued, then lets the deck go (if it's still plugged in). It sends the deck
  // nothing: a deck is closed to be handed over again (Recheck, Swap, the other deck coming or going), and CLE DC (back
  // to its own screen) then left the deck's background under the keys drawn next. Quitting blanks it (blank) first.
  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.timer);
    this.device.removeEventListener("inputreport", this.onReport);
    if (!this.device.opened) return; // unplugged
    try {
      await this.queue;
      await this.device.close();
    } catch {
      // closing anyway: nothing to tell
    }
  }
}
