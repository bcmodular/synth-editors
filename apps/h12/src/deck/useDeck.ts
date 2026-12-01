// The AJAZZ deck as the app's hardware switch (docs/h12-deck.md): finds it over WebHID (Electron grants it, see
// electron/main.cjs), shows the same 15 keys as the screen (deck/useDeckModel.ts), and a press on the deck does what
// a click does. Both ways: the keys show the H12 as read back, so a change made in the app shows on the deck too.
// AJAZZ's own Stream Dock app must be closed: macOS gives the deck to one app at a time.

import { useCallback, useEffect, useRef, useState } from "react";
import { deckInfo, HID_FILTERS, USAGE_PAGE } from "../core/deckProtocol";
import { HidDeck, type DeckHandlers } from "./hidDeck";
import { keyJpeg } from "./keyImage";
import { logosFor } from "./logos";
import { asShown, keyId, tileId } from "./pictures";
import { tileJpeg } from "./stripImage";
import type { KeyView } from "../core/deckLayout";
import type { StripTile } from "../core/deckStrip";
import type { DeckModelInfo } from "../core/deckProtocol";
import type { DeckModel } from "./useDeckModel";

const BRIGHTNESS_KEY = "h12.deckBrightness";
const DEFAULT_BRIGHTNESS = 70;

export type DeckStatus =
  | { kind: "unavailable" } // no WebHID
  | { kind: "none" }
  | { kind: "connected"; name: string }
  | { kind: "problem"; text: string };

// The collection of a known deck that takes the commands.
const isDeck = (d: HIDDevice) =>
  !!deckInfo(d) && d.collections.some((c) => c.usagePage === USAGE_PAGE);

function savedBrightness(): number {
  try {
    const v = Number(localStorage.getItem(BRIGHTNESS_KEY));
    return v > 0 && v <= 100 ? v : DEFAULT_BRIGHTNESS;
  } catch {
    return DEFAULT_BRIGHTNESS;
  }
}

function saveBrightness(v: number) {
  try {
    localStorage.setItem(BRIGHTNESS_KEY, String(v));
  } catch {
    // only a convenience
  }
}

// Asks for a deck the app hasn't been given yet (Electron picks it without a dialog).
async function requestDeck(): Promise<HIDDevice | undefined> {
  const found = await navigator.hid?.requestDevice({ filters: HID_FILTERS });
  return found?.[0];
}

const statusOf = (d: HidDeck | string): DeckStatus =>
  (typeof d === "string" ? { kind: "problem", text: d } : { kind: "connected", name: d.info.name });

// Opens a device as a deck: the deck, or what went wrong.
async function openDeck(device: HIDDevice, handlers: DeckHandlers, brightness: number): Promise<HidDeck | string> {
  const d = new HidDeck(device, handlers);
  try {
    await d.open(brightness);
    return d;
  } catch (e) {
    return `Couldn't open the deck (is AJAZZ's Stream Dock app still running?): ${String(e)}`;
  }
}

// Calls `found` with a deck that's there at start-up or plugged in later, and `gone` with one that's unplugged.
function useHidDevices(found: (d: HIDDevice) => void, gone: (d: HIDDevice) => void) {
  useEffect(() => {
    const hid = navigator.hid;
    if (!hid) return;
    const onConnect = (e: HIDConnectionEvent) => { if (isDeck(e.device)) found(e.device); };
    const onDisconnect = (e: HIDConnectionEvent) => gone(e.device);
    hid.addEventListener("connect", onConnect);
    hid.addEventListener("disconnect", onDisconnect);
    void hid.getDevices().then((all) => { const d = all.find(isDeck); if (d) found(d); });
    return () => {
      hid.removeEventListener("connect", onConnect);
      hid.removeEventListener("disconnect", onDisconnect);
    };
  }, [found, gone]);
}

// Opens a deck and keeps it while it's plugged in; reconnects when it comes back.
function useConnection(press: (index: number) => void, brightness: number) {
  const [deck, setDeck] = useState<HidDeck>();
  const [status, setStatus] = useState<DeckStatus>(navigator.hid ? { kind: "none" } : { kind: "unavailable" });
  const held = useRef<HIDDevice>(undefined); // the device opened or being opened: one deck at a time
  const latest = useRef({ press, brightness });
  latest.current = { press, brightness };

  const attach = useCallback(async (device: HIDDevice) => {
    if (held.current) return;
    held.current = device;
    const handlers = { press: (i: number) => latest.current.press(i), problem: (text: string) => setStatus({ kind: "problem", text }) };
    const d = await openDeck(device, handlers, latest.current.brightness);
    const opened = typeof d === "string" ? undefined : d;
    if (!opened) held.current = undefined;
    setDeck(opened);
    setStatus(statusOf(d));
  }, []);
  const gone = useCallback((device: HIDDevice) => {
    if (held.current !== device) return;
    held.current = undefined;
    setDeck(undefined);
    setStatus({ kind: "none" });
  }, []);
  useHidDevices(attach, gone);
  useEffect(() => () => void deck?.close(), [deck]);

  const connect = useCallback(() => requestDeck().then((d) => d && attach(d)), [attach]);

  return { deck, status, connect };
}

// Image `i` of the deck: a key, or past the keys, a tile of the strip.
async function drawAt(info: DeckModelInfo, keys: KeyView[], strip: StripTile[], i: number): Promise<Uint8Array> {
  if (i >= keys.length) return tileJpeg(strip[i - keys.length]!, info.stripPx);
  return keyJpeg(keys[i]!, info.keyPx, await logosFor(keys[i]!));
}

export function useDeck(m: DeckModel) {
  const [brightness, setBrightnessState] = useState(savedBrightness);
  const { deck, status, connect } = useConnection(m.press, brightness);

  const keys = asShown(m.keys, m.ready);
  // The keys, then the strip's tiles (indexes 15–17).
  const ids = [...keys.map(keyId), ...m.strip.map(tileId)];
  const shown = ids.join("|");
  const latest = useRef({ keys, strip: m.strip });
  latest.current = { keys, strip: m.strip };
  useEffect(() => {
    if (!deck) return;
    const { keys, strip } = latest.current;
    void deck.show(ids.map((id) => ({ id })), (i) => drawAt(deck.info, keys, strip, i));
    // `shown` stands for `ids`, so the effect runs when what the keys show changes.
  }, [deck, shown]); // eslint-disable-line react-hooks/exhaustive-deps

  // For the main process as the app quits: blank the deck before the page goes (electron/main.cjs).
  useEffect(() => {
    const w = window as { __h12BlankDeck?: () => Promise<boolean> };
    // true once a deck has been blanked (the main process says so in the terminal), false with none connected.
    w.__h12BlankDeck = async () => {
      if (!deck) return false;
      await deck.blank();
      return true;
    };
    return () => { delete w.__h12BlankDeck; };
  }, [deck]);

  const setBrightness = useCallback((v: number) => {
    setBrightnessState(v);
    saveBrightness(v);
    void deck?.setBrightness(v);
  }, [deck]);

  return { status, connect, brightness, setBrightness };
}

export type Deck = ReturnType<typeof useDeck>;
