// npm run wing:set: one named desk setting, changed through the app's own code (core/deskSettings.ts) over the native
// protocol, and read back. With no arguments it lists the settings and what the desk has. The desk's address comes
// from WING_HOST ("192.168.0.192", or with a port for the fake).

import { changeSetting, describeChange, listSettings, type Asked } from "../core/deskSettings";
import { NativeClient } from "../core/native/client";
import { tcpTransport } from "./tcp";

const NATIVE_PORT = 2222;
const CONNECT_MS = 4000;
const NOT_A_REQUEST = { out: ["Usage: WING_HOST=<address> npm run wing:set [-- <setting> <value>]"], code: 2 };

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

async function withDesk<T>(host: string, work: (client: NativeClient) => Promise<T>): Promise<T> {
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

interface Said {
  out: string[];
  code: number; // 0 unless the change was refused, didn't read back, or the desk wasn't there
}

async function change(client: NativeClient, asked: Asked): Promise<Said> {
  const c = await changeSetting(client, asked);
  return { out: [describeChange(c)], code: c.outcome === "mismatch" ? 1 : 0 };
}

const list = async (client: NativeClient): Promise<Said> => ({ out: await listSettings(client), code: 0 });

// No arguments lists; a name and a value change. Anything else isn't a request.
function request(args: string[]): ((client: NativeClient) => Promise<Said>) | null {
  const [name, value, ...more] = args;
  if (name === undefined) return list;
  return value === undefined || more.length ? null : (client) => change(client, { name, value });
}

export async function run(args: string[], host: string | undefined): Promise<Said> {
  const work = request(args);
  if (!host) return NOT_A_REQUEST;
  if (!work) return NOT_A_REQUEST;
  try {
    return await withDesk(host, work);
  } catch (e) {
    return { out: [e instanceof Error ? e.message : String(e)], code: 1 };
  }
}
