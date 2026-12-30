// npm run wing:set: one named desk setting, changed through the app's own code (core/deskSettings.ts) over the native
// protocol, and read back. With no arguments it lists the settings and what the desk has.

import { changeSetting, describeChange, listSettings, type Asked } from "../core/deskSettings";
import type { NativeClient } from "../core/native/client";
import { said, type Said } from "./desk";

const NOT_A_REQUEST = { out: ["Usage: WING_HOST=<address> npm run wing:set [-- <setting> <value>]"], code: 2 };

// 0 unless the change didn't read back.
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
  return work ? said(host, work) : NOT_A_REQUEST;
}
