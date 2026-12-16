// What the app needs from a connection to the desk, whichever protocol carries it: the native one (native/client.ts,
// the default) or OSC (client.ts).

import type { Param } from "./addresses";
import type { DeskValue } from "./value";

export interface DeskInfo {
  name: string; // the name the desk was given
  model: string; // "ngc-full" for the full-size Wing; the Rack's isn't confirmed ("wing-rack"?)
  serial: string;
  firmware: string; // "3.0.5"
}

export type LinkState = "connecting" | "connected" | "unreachable";
export type Protocol = "native" | "osc";
export const PROTOCOLS: Protocol[] = ["native", "osc"];

export class DeskTimeout extends Error {
  constructor(address: string) {
    super(`The desk didn't answer ${address}`);
    this.name = "DeskTimeout";
  }
}

// The desk's answer to the discovery datagram (and to OSC's /?): "WING,<address>,<name>,<model>,<serial>,<firmware>".
export function parseInfo(text: string): DeskInfo | null {
  const [console_, , name = "", model = "", serial = "", firmware = ""] = text.split(",").map((x) => x.trim());
  return console_ === "WING" ? { name, model, serial, firmware } : null;
}

export interface DeskLink {
  readonly link: LinkState;
  readonly info: DeskInfo | null;
  start(): void;
  stop(): void;
  read(param: Param): Promise<DeskValue>;
  // Fire and forget; callers read back. Rejects if the value can't be written at all.
  write(param: Param, value: DeskValue): Promise<void>;
  // Every value the desk reports: answers to reads, and changes made elsewhere.
  onValue(listener: (address: string, value: DeskValue) => void): () => void;
  onLink(listener: (state: LinkState, info: DeskInfo | null) => void): () => void;
}
