// The editors, the H12 app and the TR-8S Kit Loader as packaged Mac apps on this computer: where a build waits (the stage), where it is
// installed, and the move from one to the other. scripts/package-local.mjs builds them (the pre-push hook runs it),
// and the H12 app's Editor key opens the editors (apps/h12/electron/editors.cjs). A running app is never replaced:
// its build waits on the stage until the app has quit, and goes in the next time either of those two runs.
const { execFileSync } = require("node:child_process");
// In the H12 app, Electron's own fs treats an app.asar as a folder and makes up its date, so no build ever looked
// newer than the one installed. Its original-fs sees the real files.
const fs = require(process.versions.electron ? "original-fs" : "node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
// apps/<id>: what the H12 app's Editor key opens. The one list of them, which that app and its deck.json go by too.
const EDITORS = require("../packages/editor-window/editors.json");
const APPS = [...EDITORS, "h12", "tr8s"]; // everything packaged
const APPS_DIR = process.env.SYNTH_EDITORS_APPS ?? "/Applications";
// Outside Documents: signing fails in a folder that syncs with iCloud.
const STAGE = process.env.SYNTH_EDITORS_STAGE ?? path.join(os.homedir(), "Library", "Caches", "synth-editors");

const appDir = (id) => path.join(ROOT, "apps", id);
// The app's name: build.productName in its package.json, which electron-builder names the bundle after.
const productName = (id) =>
  JSON.parse(fs.readFileSync(path.join(appDir(id), "package.json"), "utf8")).build.productName;
const stageDir = (id) => path.join(STAGE, id);
// electron-builder's folder for an unpacked Mac app: mac-arm64 on Apple silicon, mac on Intel.
const stagedApp = (id) =>
  path.join(stageDir(id), process.arch === "arm64" ? "mac-arm64" : "mac", `${productName(id)}.app`);
const installedApp = (id) => path.join(APPS_DIR, `${productName(id)}.app`);
const binary = (id) => path.join(installedApp(id), "Contents", "MacOS", productName(id));

// When a bundle was built, 0 if there's no such bundle: the date (kept by the copy into place) of an Electron app's
// code, or of the file apps/tr8s/mac/package.py leaves in the Python one.
const DATED = ["app.asar", "built"];
const builtAt = (app) =>
  Math.max(...DATED.map((name) =>
    fs.statSync(path.join(app, "Contents", "Resources", name), { throwIfNoEntry: false })?.mtimeMs ?? 0));

// Whether the installed app is running (any process started from inside its bundle).
function running(id) {
  try {
    execFileSync("pgrep", ["-f", `${installedApp(id)}/Contents/`], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

// Puts a waiting build in place. "installed", "current" (nothing newer waits), "running" (it waits on) or "none".
function installStaged(id) {
  const [from, to] = [stagedApp(id), installedApp(id)];
  if (!builtAt(from)) return builtAt(to) ? "current" : "none";
  if (builtAt(from) <= builtAt(to)) return "current";
  if (running(id)) return "running";
  const incoming = path.join(APPS_DIR, `.${path.basename(to)}.incoming`);
  fs.rmSync(incoming, { recursive: true, force: true });
  execFileSync("ditto", [from, incoming]); // a copy that keeps the signature, links and dates
  fs.rmSync(to, { recursive: true, force: true });
  fs.renameSync(incoming, to);
  return "installed";
}

// The installed app's program, with any waiting build put in first. Undefined if the editor isn't installed.
function readyBinary(id) {
  try {
    installStaged(id);
  } catch (e) {
    console.warn(`Couldn't install the waiting build of ${id}:`, e.message);
  }
  return fs.existsSync(binary(id)) ? binary(id) : undefined;
}

module.exports = {
  APPS, EDITORS, ROOT, STAGE, appDir, productName, stageDir, installedApp, installStaged, readyBinary,
};
