// One connection to the desk over the native protocol for a command run from a terminal: connect, do the work, hang up.
// The desk's address comes from WING_HOST ("192.168.0.192", or with a port for the fake).

import { NativeClient } from "../core/native/client";
import { tcpTransport } from "./tcp";

// What a command says: the lines to print and its exit code.
export interface Said {
  out: string[];
  code: number;
}

const NATIVE_PORT = 2222;
const CONNECT_MS = 4000;

function connected(client: NativeClient): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("The desk didn't answer")), CONNECT_MS);
    client.onLink((state) => {
      if (state !== "connected") return;
      clearTimeout(timer);
      resolve();
    });
  });
}

export async function withDesk<T>(host: string, work: (client: NativeClient) => Promise<T>): Promise<T> {
  const [address = "", port] = host.split(":");
  const transport = tcpTransport(address, port ? Number(port) : NATIVE_PORT);
  const client = new NativeClient(transport);
  try {
    client.start();
    await connected(client);
    return await work(client);
  } finally {
    client.stop();
    transport.close();
  }
}

// The work's answer, or why it couldn't be done (no desk, a refusal), as a failure.
export async function said(host: string, work: (client: NativeClient) => Promise<Said>): Promise<Said> {
  try {
    return await withDesk(host, work);
  } catch (e) {
    return { out: [e instanceof Error ? e.message : String(e)], code: 1 };
  }
}
