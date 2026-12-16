// The UDP relay in the main process (electron/main.cjs, exposed by preload.cjs), as a transport for DeskClient.

import type { Transport } from "../core/client";
import { foundDesks, QUERY, type DiscoveryReply, type FoundDesk } from "../core/discovery";

interface WingBridge {
  host(): Promise<string>;
  setHost(text: string): Promise<string | null>;
  discover(query: Uint8Array): Promise<DiscoveryReply[]>;
  testMode(): Promise<boolean>;
  send(bytes: Uint8Array): void;
  onMessage(listener: (bytes: Uint8Array) => void): () => void;
  onError(listener: (code: string) => void): () => void;
}

declare global {
  interface Window {
    wing: WingBridge;
  }
}

export const relay: Transport = {
  send: (bytes) => window.wing.send(bytes),
  onMessage: (listener) => window.wing.onMessage(listener),
};

export const deskHost = (): Promise<string> => window.wing.host();
// The address the app will talk to, as "host:port", or null if it wasn't accepted.
export const setDeskHost = (text: string): Promise<string | null> => window.wing.setHost(text);
// Every desk that answers a broadcast on the local network.
export const findDesks = async (): Promise<FoundDesk[]> => foundDesks(await window.wing.discover(QUERY));
// True in the end-to-end tests (no real desk, no real MIDI).
export const testMode = (): Promise<boolean> => window.wing.testMode();
// Errors from the UDP socket in the main process, as Node error codes ("EHOSTUNREACH").
export const onSocketError = (listener: (code: string) => void): (() => void) => window.wing.onError(listener);
