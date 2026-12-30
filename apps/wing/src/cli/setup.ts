// npm run wing:setup: the Setup panel's check from a terminal, and with --apply its Apply. The same code as the panel:
// the rig file's targets (core/setupPlan.ts), the applier with Setup's allowed list, every write read back, then a
// second check. Save a snapshot on the desk before the first --apply on a desk that has work on it.

import studio from "../../rig/studio.json";
import { applyChanges, type ApplyResult } from "../core/applier";
import type { NativeClient } from "../core/native/client";
import { deskReadList } from "../core/readList";
import { readAll } from "../core/reader";
import type { Lookup } from "../core/rig";
import { parseRigFile, type RigFile } from "../core/rigFile";
import { desiredTargets, planSetup, SETUP_ALLOWED, showOf, type Change, type SetupPlan } from "../core/setupPlan";
import type { DeskValue } from "../core/value";
import { said, type Said } from "./desk";

const NOT_A_REQUEST = { out: ["Usage: WING_HOST=<address> npm run wing:setup [-- --apply]"], code: 2 };

// The desk as read so far: every value the client hears lands here.
function listening(client: NativeClient): Lookup {
  const cache = new Map<string, DeskValue>();
  client.onValue((address, value) => cache.set(address, value));
  return (address) => cache.get(address);
}

// What differs from the rig file. Some targets depend on what the desk has (an effect's settings on its model), so
// they are worked out again once everything is read.
async function check(client: NativeClient, rig: RigFile, get: Lookup): Promise<SetupPlan> {
  await readAll(client, desiredTargets(rig, get).map((t) => t.param));
  return planSetup(desiredTargets(rig, get), get, rig.manual);
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const line = (c: Change): string => `  ${c.area}: ${c.what} (now ${showOf(c, c.from)})`;

function differences(plan: SetupPlan): Said {
  if (!plan.changes.length) return { out: [`The desk matches the rig file (${plural(plan.unchanged, "setting")} checked).`], code: 0 };
  const n = plan.changes.length;
  return { out: [`${plural(n, "setting")} ${n === 1 ? "differs" : "differ"} from the rig file; ${plan.unchanged} match:`, ...plan.changes.map(line)], code: 1 };
}

function applied(result: ApplyResult): string[] {
  if (!result.mismatches.length) return [`Applied ${plural(result.total, "change")}, all read back.`];
  const wrong = result.mismatches.map((m) => `  ${m.change.what}: the desk reads ${showOf(m.change, m.got)}`);
  return [`Stopped after ${result.written} of ${plural(result.total, "change")}: ${plural(wrong.length, "setting")} didn't read back.`, ...wrong];
}

async function apply(client: NativeClient, rig: RigFile, get: Lookup): Promise<Said> {
  const plan = await check(client, rig, get);
  if (!plan.changes.length) return differences(plan);
  const result = await applyChanges(client, plan.changes, SETUP_ALLOWED);
  const after = differences(await check(client, rig, get));
  return { out: [...applied(result), ...after.out], code: after.code };
}

// No arguments checks; --apply applies. Anything else isn't a request.
const WORK: Record<string, typeof apply> = { "": async (client, rig, get) => differences(await check(client, rig, get)), "--apply": apply };

export async function run(args: string[], host: string | undefined, file: unknown = studio): Promise<Said> {
  const work = args.length > 1 ? undefined : WORK[args[0] ?? ""];
  if (!host) return NOT_A_REQUEST;
  if (!work) return NOT_A_REQUEST;
  return said(host, async (client) => {
    const rig = parseRigFile(file);
    const get = listening(client);
    await readAll(client, deskReadList());
    return work(client, rig, get);
  });
}
