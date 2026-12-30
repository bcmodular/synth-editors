// A TCP connection to the desk for the native client, from plain Node: what the Electron main process's relay
// (electron/main.cjs) is to the app's window. One connection, not retried.

import net from "node:net";
import type { StreamTransport } from "../core/native/client";

export interface TcpTransport extends StreamTransport {
  close(): void;
}

export function tcpTransport(host: string, port: number): TcpTransport {
  const socket = net.createConnection({ host, port });
  socket.setNoDelay(true);
  socket.on("error", () => undefined); // a failure shows as the connection closing
  let open = false;
  const openListeners = new Set<(open: boolean) => void>();
  const setOpen = (now: boolean) => {
    open = now;
    for (const l of openListeners) l(now);
  };
  socket.on("connect", () => setOpen(true));
  socket.on("close", () => setOpen(false));
  return {
    send: (bytes) => void socket.write(bytes),
    onData: (listener) => {
      const heard = (data: Buffer) => listener(new Uint8Array(data));
      socket.on("data", heard);
      return () => void socket.off("data", heard);
    },
    onOpen: (listener) => {
      openListeners.add(listener);
      return () => void openListeners.delete(listener);
    },
    isOpen: async () => open,
    close: () => void socket.destroy(),
  };
}
