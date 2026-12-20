// The AJAZZ decks as the app's hardware switch (docs/h12-deck.md): finds them over WebHID (Electron grants them, see
// electron/main.cjs), shows each the keys its face has (deck/useDeckModel.ts), and a press on a deck does what a click
// does. The main process hands them over as left and right by their serial numbers (mainProcess.ts), and Swap decks
// swaps them; one deck alone takes the side it has with the other plugged in. AJAZZ's own Stream Dock app must be closed: macOS gives
// a deck to one app at a time.

import { useCallback, useEffect, useRef, useState } from "react";
import { deckInfo, HID_FILTERS, USAGE_PAGE } from "../core/deckProtocol";
import { mainProcess, type FaceRole } from "../mainProcess";
import { HidDeck, type DeckHandlers } from "./hidDeck";
import { keyJpeg } from "./keyImage";
import { logosFor } from "./logos";
import { asShown, keyId, tileId } from "./pictures";
import { tileJpeg } from "./stripImage";
import type { DeckModelInfo } from "../core/deckProtocol";
import type { DeckFace } from "./useDeckModel";

const BRIGHTNESS_KEY = "h12.deckBrightness";
const DEFAULT_BRIGHTNESS = 70;

export type DeckStatus =
  | { kind: "unavailable" } // no WebHID
  | { kind: "none" }
  | { kind: "connected"; name: string; roles: FaceRole[] } // which are plugged in: one of them, or both
  | { kind: "problem"; text: string };

type Held = Partial<Record<FaceRole, HidDeck>>;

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

type TakesDeck = { __h12TakeDeck?: () => Promise<void> };

// The deck for a role. Electron picks it without a dialog, by the role; requestDevice() needs a user gesture, so the
// main process runs it as one (mainProcess.ts › takeDeck). In a browser, from a click (Recheck decks).
async function requestDeck(hid: HID, role: FaceRole): Promise<HIDDevice | undefined> {
  const ask = () => hid.requestDevice({ filters: HID_FILTERS });
  const main = mainProcess();
  if (!main) return (await ask())[0];
  let found: HIDDevice[] = [];
  (window as TakesDeck).__h12TakeDeck = async () => { found = await ask(); };
  await main.takeDeck(role);
  console.info(`[decks] asked for the ${role}: got ${found.length}`, found.map((d) => `${d.productName} opened=${d.opened}`));
  return found[0];
}

// A deck just plugged in may not open at once, and macOS sends an event per interface: the decks are handed over
// this long after the last plug or unplug, and opening one is tried a few times, this far apart.
const SETTLE_MS = 400;
const OPEN_TRIES = 3;

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Opens a device as a deck: the deck, or what went wrong.
async function openDeck(device: HIDDevice, handlers: DeckHandlers, brightness: number): Promise<HidDeck | string> {
  let failed: unknown;
  for (let tries = 0; tries < OPEN_TRIES; tries++) {
    if (tries > 0) await pause(SETTLE_MS);
    const d = new HidDeck(device, handlers);
    try {
      await d.open(brightness);
      return d;
    } catch (e) {
      failed = e;
      await d.close();
    }
  }
  return `Couldn't open the deck (is AJAZZ's Stream Dock app still running?): ${String(failed)}`;
}

const ROLES: FaceRole[] = ["left", "right"];

// The roles to ask for with `count` decks plugged in. The main process says which a lone deck is (it gets no deck
// for the other); in a browser, with no main process, a deck is the left one.
const rolesFor = (count: number): FaceRole[] => (mainProcess() ? ROLES : ROLES.slice(0, 1)).slice(0, count ? 2 : 0);

const sameDecks = (held: Held, count: number) => {
  const have = Object.values(held);
  return have.length === Math.min(count, ROLES.length) && have.every((d) => d.device.opened);
};

function statusOf(held: Held, problem: string | undefined): DeckStatus {
  if (problem) return { kind: "problem", text: problem };
  const decks = Object.values(held);
  if (decks.length === 0) return { kind: "none" };
  return { kind: "connected", name: decks[0]!.info.name, roles: ROLES.filter((r) => held[r]) };
}

interface Attach {
  hid: HID;
  roles: FaceRole[];
  handlers: (role: FaceRole) => DeckHandlers;
  brightness: number;
}

// Opens a deck for each role, in turn (the main process hands them over one request at a time).
async function attachAll(a: Attach): Promise<{ held: Held; problem?: string }> {
  const held: Held = {};
  let problem: string | undefined;
  for (const role of a.roles) {
    const device = await requestDeck(a.hid, role);
    const d = device ? await openDeck(device, a.handlers(role), a.brightness) : undefined;
    if (typeof d === "string") problem = d;
    else if (d) held[role] = d;
  }
  return { held, problem };
}

// Opens the decks and keeps them while they're plugged in: whenever one comes or goes, the decks are handed over
// again in their roles.
function useConnections(press: (role: FaceRole, index: number) => void, brightness: number) {
  const [held, setHeld] = useState<Held>({});
  const [status, setStatus] = useState<DeckStatus>(navigator.hid ? { kind: "none" } : { kind: "unavailable" });
  const current = useRef<Held>({});
  const chain = useRef<Promise<void>>(Promise.resolve());
  const latest = useRef({ press, brightness });
  latest.current = { press, brightness };

  const handlers = useCallback((role: FaceRole): DeckHandlers => ({
    press: (i) => latest.current.press(role, i),
    problem: (text) => {
      console.warn(`[decks] the ${role} deck: ${text}`);
      setStatus({ kind: "problem", text });
    } }), []);

  // `force`: hand them over again even if nothing changed (Swap decks, Recheck decks); `atLeast`: try for that many.
  const refresh = useCallback((force = false, atLeast = 0) => {
    const hid = navigator.hid;
    if (!hid) return Promise.resolve();
    chain.current = chain.current.then(async () => {
      const count = Math.max(atLeast, (await hid.getDevices()).filter(isDeck).length);
      console.info(`[decks] refresh: ${count} plugged in, force=${force}, held ${Object.keys(current.current).join(",") || "none"}`);
      if (!force && sameDecks(current.current, count)) return;
      await Promise.all(Object.values(current.current).map((d) => d.close()));
      const { held, problem } = await attachAll({ hid, roles: rolesFor(count), handlers, brightness: latest.current.brightness });
      current.current = held;
      console.info(`[decks] now holding ${Object.keys(held).join(",") || "none"}${problem ? `; problem: ${problem}` : ""}`);
      setHeld(held);
      setStatus(statusOf(held, problem));
    }).catch((e: unknown) => setStatus({ kind: "problem", text: `The decks: ${String(e)}` }));
    return chain.current;
  }, [handlers]);

  useEffect(() => {
    const hid = navigator.hid;
    if (!hid) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const changed = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void refresh(), SETTLE_MS);
    };
    hid.addEventListener("connect", changed);
    hid.addEventListener("disconnect", changed);
    void refresh();
    return () => {
      clearTimeout(timer);
      hid.removeEventListener("connect", changed);
      hid.removeEventListener("disconnect", changed);
    };
  }, [refresh]);
  useEffect(() => () => Object.values(current.current).forEach((d) => void d.close()), []);

  // Looks for the decks again and hands them over afresh, whatever the app thinks is plugged in.
  const recheck = useCallback(() => refresh(true, 1), [refresh]);
  const swap = useCallback(async () => {
    await mainProcess()?.swapDecks();
    await refresh(true);
  }, [refresh]);
  return { held, status, recheck, swap };
}

// Image `i` of a deck: a key, or past the keys, a tile of the strip.
async function drawAt(info: DeckModelInfo, face: DeckFace, i: number): Promise<Uint8Array> {
  const { keys, strip } = face;
  if (i >= keys.length) return tileJpeg(strip[i - keys.length]!, info.stripPx);
  return keyJpeg(keys[i]!, info.keyPx, await logosFor(keys[i]!));
}

// A face as its deck shows it: keys greyed only while the H12 isn't ready (deck/pictures.ts).
const shownFace = (f: DeckFace, ready: boolean): DeckFace => ({ ...f, keys: asShown(f.keys, ready) });
const idsOf = (f: DeckFace) => [...f.keys.map(keyId), ...f.strip.map(tileId)];

// Sends each held deck its face's keys and tiles (only those that changed: HidDeck.show).
function useDrawing(held: Held, faces: DeckFace[], ready: boolean) {
  const shown = faces.map((f) => shownFace(f, ready));
  const all = shown.map((f) => `${f.role}=${idsOf(f).join("|")}`).join("\n");
  const latest = useRef(shown);
  latest.current = shown;
  useEffect(() => {
    for (const face of latest.current) {
      const deck = held[face.role];
      if (deck) void deck.show(idsOf(face).map((id) => ({ id })), (i) => drawAt(deck.info, face, i));
    }
    // `all` stands for the faces, so the effect runs when what a deck shows changes.
  }, [held, all]); // eslint-disable-line react-hooks/exhaustive-deps
}

// The decks connected now, by role.
export function useDecks(press: (role: FaceRole, index: number) => void) {
  const [brightness, setBrightnessState] = useState(savedBrightness);
  const { held, status, recheck, swap } = useConnections(press, brightness);

  // For the main process as the app quits: blank the decks before the page goes (electron/main.cjs).
  useEffect(() => {
    const w = window as { __h12BlankDeck?: () => Promise<boolean> };
    // true once a deck has been blanked (the main process says so in the terminal), false with none connected.
    w.__h12BlankDeck = async () => {
      const decks = Object.values(held);
      await Promise.all(decks.map((d) => d.blank()));
      return decks.length > 0;
    };
    return () => { delete w.__h12BlankDeck; };
  }, [held]);

  const setBrightness = useCallback((v: number) => {
    setBrightnessState(v);
    saveBrightness(v);
    Object.values(held).forEach((d) => void d.setBrightness(v));
  }, [held]);

  return { held, status, recheck, swap, brightness, setBrightness };
}

export type Decks = ReturnType<typeof useDecks>;

// The decks showing the model's faces.
export const useDeckFaces = (decks: Decks, faces: DeckFace[], ready: boolean) => useDrawing(decks.held, faces, ready);
