// Opens a synth's editor (TB-3, JV-2080, SP-404, S-1) on the editor screen, the Iiyama, and moves the pointer there.
// A synth maker's own app opens there too, another way (makersApps.cjs); the rest of this is about our editors.
// The editor goes there itself: it's launched with --show-on=<the screen's name> (packages/editor-window), and if
// it's already running, that launch hands the argument to the running one and quits. The editor is the packaged app
// in /Applications when there is one (scripts/package-local.mjs builds them on each push; a build that was waiting
// for the app to quit goes in first), so it runs under its own name and icon. Without one it's a run from this
// checkout: a running editor gets the hand-over at once; else, if its build (dist/) is older than its sources, it's
// built first (npm start), which takes a few seconds.
const { execFile, spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { app, screen } = require("electron");
const { isMakersApp, openMakersApp, staysPut } = require("./makersApps.cjs");

// The checkout the editors are built from. A packaged H12 app has it from its build (scripts/package-local.mjs
// records it in package.json); one built any other way has none, and can't open editors.
const ROOT = app.isPackaged ? require("../package.json").checkout : path.resolve(__dirname, "..", "..", "..");
// The editors there are: apps/<id>, workspace @synth-editors/<id>. One list, also for packaging and the deck's keys.
const EDITORS = new Set(require("@synth-editors/editor-window/editors.json"));
const EDITOR_SCREEN = /PLE2208|iiyama/i;
// What the editor mustn't inherit from this app's run: its dev server, and its tests' switches.
const NOT_PASSED_ON = ["VITE_DEV_SERVER_URL", "E2E_HIDDEN", "ELECTRON_RUN_AS_NODE"];

const editorScreen = () => screen.getAllDisplays().find((d) => EDITOR_SCREEN.test(d.label ?? ""));

// The pid in a Chromium SingletonLock link ("host-1234"), if that process is alive.
function lockHolder(link) {
  const pid = Number(link.split("-").pop());
  try {
    process.kill(pid, 0);
    return pid;
  } catch {
    return undefined;
  }
}

// Whether the editor holds its profile's single-instance lock (packages/editor-window): it's running.
function running(id) {
  try {
    const link = fs.readlinkSync(path.join(app.getPath("appData"), "@synth-editors", id, "SingletonLock"));
    return lockHolder(link) !== undefined;
  } catch {
    return false;
  }
}

// The newest change to a file under `p` (dependencies and builds left out).
function newest(p) {
  const stat = fs.statSync(p, { throwIfNoEntry: false });
  if (!stat?.isDirectory()) return stat?.mtimeMs ?? 0;
  const names = fs.readdirSync(p).filter((n) => n !== "node_modules" && n !== "dist" && !n.startsWith("."));
  return Math.max(0, ...names.map((n) => newest(path.join(p, n))));
}

// Whether the editor's build is missing or older than its page's sources or the shared packages.
function stale(appDir) {
  const built = fs.statSync(path.join(appDir, "dist", "index.html"), { throwIfNoEntry: false })?.mtimeMs ?? 0;
  const sources = [path.join(appDir, "src"), path.join(appDir, "index.html"), path.join(ROOT, "packages")];
  return Math.max(...sources.map(newest)) > built;
}

function environment() {
  const env = { ...process.env, PATH: `/opt/homebrew/bin:${process.env.PATH ?? ""}` };
  for (const k of NOT_PASSED_ON) delete env[k];
  return env;
}

// The installed editor's program (scripts/localApps.cjs, read from the checkout), if it's installed.
function packagedBinary(id) {
  try {
    return require(path.join(ROOT, "scripts", "localApps.cjs")).readyBinary(id);
  } catch (e) {
    console.warn("Couldn't look for the packaged editor:", e.message);
    return undefined;
  }
}

// The command for a run from the checkout, and whether it builds first. Electron itself can only start it from a
// checkout run of this app: the packaged app's program is this app, so that one always goes through npm start.
function checkoutRun(id, args) {
  const appDir = path.join(ROOT, "apps", id);
  const direct = !app.isPackaged && (running(id) || !stale(appDir));
  if (direct) return { cmd: process.execPath, argv: [appDir, ...args], note: "" };
  return { cmd: "npm", argv: ["start", "-w", `@synth-editors/${id}`, "--", ...args], note: " (building it first)" };
}

function launch(id, args) {
  const packaged = packagedBinary(id);
  const run = packaged ? { cmd: packaged, argv: args, note: " (the packaged app)" } : checkoutRun(id, args);
  const { cmd, argv, note } = run;
  console.log(`Opening the ${id} editor${note}.`);
  const child = spawn(cmd, argv, { cwd: ROOT, env: environment(), detached: true, stdio: "ignore" });
  child.on("error", (e) => console.warn(`Couldn't open the ${id} editor:`, e.message));
  child.unref();
}

// The pointer to the middle of a display (CoreGraphics through JavaScript for Automation: no permission needed).
function pointerTo({ bounds: b }) {
  const at = { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
  const js = `ObjC.import("CoreGraphics"); $.CGWarpMouseCursorPosition(${JSON.stringify(at)}); ` +
    "$.CGAssociateMouseAndMouseCursorPosition(true)";
  execFile("osascript", ["-l", "JavaScript", "-e", js], (e) => e && console.warn("Couldn't move the pointer:", e.message));
}

function openOurs(id, display) {
  if (!EDITORS.has(id)) return `No editor called ${id}`;
  if (!ROOT) return "This build of the app doesn't know where the editors are";
  launch(id, display ? [`--show-on=${display.label}`] : []);
  return undefined;
}

// Opens editor or maker's app `id` on the editor screen (or where it last was, with that screen off), and moves the
// pointer there; Reaper only comes to the front, wherever it is. A message if it can't.
async function openEditor(id) {
  const display = staysPut(id) ? undefined : editorScreen();
  const problem = isMakersApp(id) ? await openMakersApp(id, { root: ROOT, screenName: display?.label })
    : openOurs(id, display);
  if (display && !problem) pointerTo(display);
  return problem;
}

module.exports = { openEditor };
