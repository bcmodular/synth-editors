// Finding the desk on the network: the app broadcasts the text "WING?" to UDP port 2222 (electron/main.cjs) and every
// Wing answers "WING,<address>,<name>,<model>,<serial>,<firmware>". The main process only moves bytes; the answers are
// read here. The same datagram sent to one desk asks what it is.

import { parseInfo, type DeskInfo } from "./link";

export interface FoundDesk {
  host: string; // where it answered from, as "address:port": the form the app shows and connects to
  name: string; // the name the desk was given
  model: string;
  firmware: string;
}

export interface DiscoveryReply {
  from: string; // "address:port" of the sender
  bytes: Uint8Array;
}

// The desk answers discovery, and takes its native protocol, on this port; OSC is on the next (electron/main.cjs).
export const DISCOVERY_PORT = 2222;
export const QUERY = new TextEncoder().encode("WING?");

export const readIdentity = (bytes: Uint8Array): DeskInfo | null => parseInfo(new TextDecoder().decode(bytes).replace(/\0+$/, ""));

function readReply(reply: DiscoveryReply): FoundDesk | null {
  const info = readIdentity(reply.bytes);
  return info ? { host: reply.from, name: info.name, model: info.model, firmware: info.firmware } : null;
}
// One entry per desk: it answers each broadcast address it hears, so the same desk often replies more than once.
export function foundDesks(replies: DiscoveryReply[]): FoundDesk[] {
  const byHost = new Map<string, FoundDesk>();
  for (const r of replies) {
    const desk = readReply(r);
    if (desk && !byHost.has(desk.host)) byHost.set(desk.host, desk);
  }
  return [...byHost.values()];
}
