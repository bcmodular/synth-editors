// The relay in the main process (electron/main.cjs, exposed by preload.cjs), as the transport for the desk client:
// TCP for the desk's native protocol.

import { foundDesks, QUERY, readIdentity, type DiscoveryReply, type FoundDesk } from "../core/discovery";
import type { DeskInfo } from "../core/link";
import type { StreamTransport } from "../core/native/client";

interface WingBridge {
  host(): Promise<string>;
  setHost(text: string): Promise<string | null>;
  discover(query: Uint8Array): Promise<DiscoveryReply[]>;
  testMode(): Promise<boolean>;
  identify(query: Uint8Array): Promise<Uint8Array | null>;
  tcpSend(bytes: Uint8Array): void;
  tcpIsOpen(): Promise<boolean>;
  onTcpData(listener: (bytes: Uint8Array) => void): () => void;
  onTcpOpen(listener: (open: boolean) => void): () => void;
  onError(listener: (code: string) => void): () => void;
}

declare global {
  interface Window {
    wing: WingBridge;
  }
}

export const stream: StreamTransport = {
  send: (bytes) => window.wing.tcpSend(bytes),
  onData: (listener) => window.wing.onTcpData(listener),
  onOpen: (listener) => window.wing.onTcpOpen(listener),
  isOpen: () => window.wing.tcpIsOpen(),
};

// What the desk at the current address says it is, or null if it doesn't answer.
export const identify = async (): Promise<DeskInfo | null> => {
  const answer = await window.wing.identify(QUERY);
  return answer ? readIdentity(answer) : null;
};

export const deskHost = (): Promise<string> => window.wing.host();
// The address the app will talk to, as "host:port", or null if it wasn't accepted.
export const setDeskHost = (text: string): Promise<string | null> => window.wing.setHost(text);
// Every desk that answers a broadcast on the local network.
export const findDesks = async (): Promise<FoundDesk[]> => foundDesks(await window.wing.discover(QUERY));
// True in the end-to-end tests (no real desk, no real MIDI).
export const testMode = (): Promise<boolean> => window.wing.testMode();
// Errors from the sockets in the main process, as Node error codes ("EHOSTUNREACH").
export const onSocketError = (listener: (code: string) => void): (() => void) => window.wing.onError(listener);
