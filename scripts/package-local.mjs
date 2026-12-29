// Packages the editors, the H12 app and the TR-8S Kit Loader as Mac apps for this computer and installs them in /Applications, so they run
// under their own names and icons (a run from the checkout shows as "Electron"). Each build records where this
// checkout is (package.json › checkout), which the packaged H12 app needs to find the editors (electron/editors.cjs).
//
//   node scripts/package-local.mjs              all of them
//   node scripts/package-local.mjs tb3 sp404    just these
//   node scripts/package-local.mjs --pre-push   what .githooks/pre-push runs: reads git's list of pushed refs, works
//                                               out which apps the push changes, and builds those in the
//                                               background, so the push doesn't wait
//
// One build at a time (a lock on the stage). Progress goes to ~/Library/Logs/synth-editors-package.log in the
// background, with a notification at the end. scripts/localApps.cjs says where builds wait and where they go.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const local = createRequire(import.meta.url)("./localApps.cjs");
const { APPS, ROOT, STAGE } = local;
const LOG = path.join(os.homedir(), "Library", "Logs", "synth-editors-package.log");
const LOCK = path.join(STAGE, "lock");
const LOCK_STALE_MS = 15 * 60_000;
const NO_COMMIT = /^0+$/;
const SHARED = /^(packages\/|package-lock\.json$|scripts\/(localApps|package-local)\.)/; // these change every app
const OUTCOME = {
  installed: "installed",
  current: "already current",
  running: "built; it goes in once the app has quit",
  none: "not built",
};

const say = (line) => console.log(`${new Date().toLocaleString("sv")}  ${line}`); // local time, as 2026-12-10 21:26:25
const git = (...args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8" });

// The files a pushed ref changes. Undefined when that can't be told (a new branch): build everything.
function pushedFiles(line) {
  const [, localSha, , remoteSha] = line.split(" ");
  if (!localSha || NO_COMMIT.test(localSha)) return []; // a deleted ref
  if (NO_COMMIT.test(remoteSha)) return undefined;
  try {
    return git("diff", "--name-only", remoteSha, localSha).split("\n").filter(Boolean);
  } catch {
    return undefined; // the remote's commit isn't here (not fetched)
  }
}

const appsFor = (files) =>
  files.some((f) => SHARED.test(f)) ? APPS : APPS.filter((id) => files.some((f) => f.startsWith(`apps/${id}/`)));

// The apps a push changes, from the lines git gives a pre-push hook.
function appsPushed(stdin) {
  const lists = stdin.split("\n").filter(Boolean).map(pushedFiles);
  return lists.includes(undefined) ? APPS : appsFor(lists.flat());
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const lockAge = () => Date.now() - (fs.statSync(LOCK, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());

// Waits for any other build to end, then takes the lock. A lock left by a build that died is taken over.
async function takeLock() {
  fs.mkdirSync(STAGE, { recursive: true });
  for (;;) {
    try {
      fs.mkdirSync(LOCK);
      return;
    } catch {
      if (lockAge() > LOCK_STALE_MS) fs.rmSync(LOCK, { recursive: true, force: true });
      else await sleep(3000);
    }
  }
}

function run(cmd, args, cwd) {
  const env = { ...process.env, CSC_IDENTITY_AUTO_DISCOVERY: "false" }; // no certificate: the config's ad hoc signing
  const r = spawnSync(cmd, args, { cwd, stdio: "inherit", env });
  if (r.status !== 0) throw new Error(`${cmd} ${args[0]} failed`);
}

// The TR-8S Kit Loader is a Python app: its own script makes the bundle, from the Python set up in its folder.
function buildPython(id) {
  const cwd = local.appDir(id);
  const python = path.join(cwd, ".venv", "bin", "python");
  if (!fs.existsSync(python)) throw new Error(`its Python isn't set up: see apps/${id}/README.md`);
  run(python, ["mac/package.py", local.stageDir(id)], cwd);
}

// An Electron app: its page, then the bundle.
function buildElectron(id) {
  const cwd = local.appDir(id);
  const arch = process.arch === "arm64" ? "--arm64" : "--x64";
  const out = `-c.directories.output=${local.stageDir(id)}`;
  const checkout = `-c.extraMetadata.checkout=${ROOT}`;
  const builder = ["electron-builder", "--mac", "dir", arch, "--publish", "never", out, checkout];
  run("npx", ["vite", "build"], cwd);
  run("npx", builder, cwd);
}

// Builds one app onto the stage, then installs it. Returns what happened, in words.
function packageApp(id) {
  try {
    fs.utimesSync(LOCK, new Date(), new Date()); // still alive
    if (id === "tr8s") buildPython(id);
    else buildElectron(id);
    return OUTCOME[local.installStaged(id)];
  } catch (e) {
    return `FAILED (${e.message})`;
  }
}

function notify(text) {
  const script = `display notification ${JSON.stringify(text)} with title "Synth editors packaged"`;
  spawnSync("osascript", ["-e", script], { stdio: "ignore" });
}

// Puts in any builds that were waiting for their apps to quit (the ones about to be rebuilt can wait for that).
function installWaiting(ids) {
  for (const id of APPS.filter((a) => !ids.includes(a))) {
    try {
      const went = local.installStaged(id) === "installed";
      if (went) say(`${local.productName(id)}: installed the build that was waiting`);
    } catch (e) {
      say(`${local.productName(id)}: couldn't install the waiting build (${e.message})`);
    }
  }
}

async function packageAll(ids, background) {
  await takeLock();
  try {
    installWaiting(ids);
    const lines = ids.map((id) => {
      say(`Packaging ${local.productName(id)}`);
      const line = `${local.productName(id)}: ${packageApp(id)}`;
      say(line);
      return line;
    });
    if (background) notify(lines.join("\n"));
    return lines.every((l) => !l.includes("FAILED"));
  } finally {
    fs.rmSync(LOCK, { recursive: true, force: true });
  }
}

// Starts this script again on its own, writing to the log, and returns at once.
function inBackground(ids) {
  fs.mkdirSync(path.dirname(LOG), { recursive: true });
  const out = fs.openSync(LOG, "a");
  const args = [fileURLToPath(import.meta.url), "--background", ...ids];
  spawn(process.execPath, args, { cwd: ROOT, detached: true, stdio: ["ignore", out, out] }).unref();
}

function prePush() {
  const ids = appsPushed(fs.readFileSync(0, "utf8"));
  if (!ids.length) return;
  inBackground(ids);
  console.log(`Repackaging ${ids.map(local.productName).join(", ")} in the background (log: ${LOG}).`);
}

async function main(args) {
  if (process.platform !== "darwin") return; // the installed apps are a Mac arrangement
  if (args[0] === "--pre-push") return prePush();
  const background = args[0] === "--background";
  const ids = args.filter((a) => !a.startsWith("--"));
  const unknown = ids.filter((id) => !APPS.includes(id));
  if (unknown.length) throw new Error(`No app called ${unknown.join(", ")} (there are: ${APPS.join(", ")})`);
  const ok = await packageAll(ids.length ? ids : APPS, background);
  process.exitCode = ok ? 0 : 1;
}

await main(process.argv.slice(2));
