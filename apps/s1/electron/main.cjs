// Electron main process for the S-1 editor: one window with Web MIDI granted to our own page, the library of S-1
// backups (folders of S1_PTN<bank>-<nn>.PRM files) and the S-1's backup drive. The renderer never touches the disk:
// everything goes through the IPC handlers below, exposed to the page by preload.cjs.
const { app, BrowserWindow, dialog, ipcMain, Menu, session, shell } = require("electron");
const { execFile } = require("node:child_process");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const { oneInstance, showAsAsked } = require("@synth-editors/editor-window");
const { keepWindowState, loadWindowState } = require("@synth-editors/window-state");

const PERMISSIONS = new Set(["midi", "midiSysex"]);
const APP_NAME = "S-1 Editor";

// The app's name in the menu bar, the Dock and About, in dev too. Settings stay under the package's name.
const userData = app.getPath("userData");
app.setName(APP_NAME);
app.setPath("userData", userData);

// End-to-end tests set this to keep the window off screen and out of the Dock, painting as if it were shown.
const HIDDEN = process.env.E2E_HIDDEN === "1";
const FIRST = HIDDEN || oneInstance(() => win);

// Where drives appear (the tests point this at a temp folder), and how often to look.
const VOLUMES = process.env.S1_VOLUMES || "/Volumes";
const DRIVE_POLL_MS = Number(process.env.S1_DRIVE_POLL_MS || 1500);
const PATTERN_FILE = /^S1_PTN[1-4]-(0[1-9]|1[0-6])\.PRM$/i;

// Dev builds open a DevTools port on localhost, so a script (or Claude) can drive the editor and read its MIDI log.
if (process.env.VITE_DEV_SERVER_URL) {
  app.commandLine.appendSwitch("remote-debugging-port", "9231");
  app.commandLine.appendSwitch("remote-debugging-address", "127.0.0.1");
}

let win = null;

function createWindow() {
  const remember = !HIDDEN; // the tests leave the window's kept position alone
  const { maximized, ...bounds } = loadWindowState(remember, { width: 1400, height: 900 });
  win = new BrowserWindow({
    ...bounds,
    title: APP_NAME,
    backgroundColor: "#121214",
    autoHideMenuBar: process.platform !== "darwin",
    show: !HIDDEN,
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), backgroundThrottling: !HIDDEN },
  });
  if (maximized) win.maximize();
  keepWindowState(win, remember);
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) win.loadURL(devUrl);
  else win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  win.on("closed", () => {
    win = null;
    stopWatching();
  });
}

const tell = (channel, ...args) => win && !win.isDestroyed() && win.webContents.send(channel, ...args);

// --- Library ---------------------------------------------------------------------------------
// One root folder. A backup is any folder in it holding S-1 pattern files; imports go to Backups/<date time>/.

let root = null;
let watcher = null;
let changeTimer;

function abs(rel) {
  if (!root) throw new Error("No library folder chosen");
  const p = path.resolve(root, rel);
  if (p !== root && !p.startsWith(root + path.sep)) throw new Error("Path is outside the library");
  return p;
}

const relOf = (p) => path.relative(root, p).split(path.sep).join("/");

async function openRoot(dir) {
  const stat = await fsp.stat(dir).catch(() => null);
  if (!stat?.isDirectory()) throw new Error(`Library folder not found: ${dir}`);
  root = path.resolve(dir);
  watcher?.close();
  watcher = fs.watch(root, { recursive: true }, () => {
    clearTimeout(changeTimer);
    changeTimer = setTimeout(() => tell("lib:changed"), 150);
  });
  return root;
}

// Every folder (to 4 levels down) with at least one pattern file in it.
async function findBackups(dir, depth = 0) {
  const entries = await fsp.readdir(dir, { withFileTypes: true }).catch(() => []);
  const files = entries.filter((e) => e.isFile() && PATTERN_FILE.test(e.name)).map((e) => e.name.toUpperCase());
  const found = [];
  if (files.length) {
    const st = await fsp.stat(dir);
    found.push({ path: relOf(dir), name: path.basename(dir), files: files.sort(), modified: st.mtimeMs });
  }
  if (depth >= 4) return found;
  for (const e of entries) {
    if (e.isDirectory() && !e.name.startsWith(".")) found.push(...(await findBackups(path.join(dir, e.name), depth + 1)));
  }
  return found;
}

// A backup's pattern files as text, by upper-case file name.
async function readBackup(rel) {
  const dir = abs(rel);
  const names = (await fsp.readdir(dir)).filter((n) => PATTERN_FILE.test(n));
  const texts = await Promise.all(names.map((n) => fsp.readFile(path.join(dir, n), "latin1")));
  return Object.fromEntries(names.map((n, i) => [n.toUpperCase(), texts[i]]));
}

function registerLibraryIpc() {
  ipcMain.handle("lib:choose", async () => {
    const r = await dialog.showOpenDialog(win, {
      title: "Choose the folder for S-1 backups",
      properties: ["openDirectory", "createDirectory"],
    });
    return r.canceled || !r.filePaths[0] ? null : openRoot(r.filePaths[0]);
  });
  ipcMain.handle("lib:open", (_e, dir) => openRoot(dir));
  ipcMain.handle("lib:backups", () => findBackups(abs("")));
  ipcMain.handle("lib:readBackup", (_e, rel) => readBackup(rel));
  ipcMain.handle("lib:reveal", (_e, rel) => shell.showItemInFolder(abs(rel)));
}

// --- The S-1's drive ---------------------------------------------------------------------------
// Powered on holding [PLAY], the S-1 mounts as a drive called S-1 with its patterns in BACKUP/. The page is told when
// it comes and goes; IMPORT copies BACKUP/ into the library; EJECT unmounts it.

let drive = null; // { path, patterns } while mounted
let pollTimer;

async function findDrive() {
  const names = await fsp.readdir(VOLUMES).catch(() => []);
  const name = names.find((n) => /^S-1( \d+)?$/.test(n));
  if (!name) return null;
  const at = path.join(VOLUMES, name);
  const backup = await fsp.readdir(path.join(at, "BACKUP")).catch(() => []);
  return { path: at, patterns: backup.filter((n) => PATTERN_FILE.test(n)).length };
}

async function pollDrive() {
  const next = await findDrive();
  if (JSON.stringify(next) !== JSON.stringify(drive)) {
    drive = next;
    tell("drive:changed", drive);
  }
  pollTimer = setTimeout(pollDrive, DRIVE_POLL_MS);
}

function stopWatching() {
  clearTimeout(changeTimer);
  clearTimeout(pollTimer);
  watcher?.close();
  watcher = null;
}

const two = (n) => String(n).padStart(2, "0");
const stamp = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}`;

async function freeFolder(base) {
  for (let i = 1; ; i++) {
    const p = i === 1 ? base : `${base} (${i})`;
    if (!(await fsp.stat(p).catch(() => null))) return p;
  }
}

// Copies the drive's pattern files into Backups/<date time>/ in the library; returns that folder, relative.
async function importBackup() {
  if (!drive) throw new Error("The S-1's drive isn't mounted");
  const from = path.join(drive.path, "BACKUP");
  const names = (await fsp.readdir(from)).filter((n) => PATTERN_FILE.test(n));
  if (!names.length) throw new Error("The S-1's BACKUP folder has no pattern files");
  const to = await freeFolder(path.join(abs("Backups"), stamp(new Date())));
  await fsp.mkdir(to, { recursive: true });
  for (const n of names) await fsp.copyFile(path.join(from, n), path.join(to, n));
  return relOf(to);
}

function eject() {
  if (!drive) return Promise.resolve();
  if (process.env.S1_VOLUMES) return fsp.rm(drive.path, { recursive: true, force: true }); // tests: the drive goes
  return new Promise((resolve, reject) =>
    execFile("diskutil", ["eject", drive.path], (err, _out, stderr) => (err ? reject(new Error(stderr || err.message)) : resolve())));
}

function registerDriveIpc() {
  ipcMain.handle("drive:state", () => drive);
  ipcMain.handle("drive:import", () => importBackup());
  ipcMain.handle("drive:eject", () => eject());
}

// The standard menus, under the app's name on the Mac.
function buildMenu() {
  const mac = process.platform === "darwin";
  const appMenu = { role: "appMenu", label: APP_NAME };
  const menus = [...(mac ? [appMenu] : []), { role: "fileMenu" }, { role: "editMenu" }, { role: "viewMenu" }, { role: "windowMenu" }];
  Menu.setApplicationMenu(Menu.buildFromTemplate(menus));
}

app.whenReady().then(() => {
  if (!FIRST) return; // quitting: another instance has it
  if (HIDDEN) app.dock?.hide();
  app.setAboutPanelOptions({ applicationName: APP_NAME, credits: "Editor and pattern librarian for the Roland S-1. BC Modular." });
  buildMenu();
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => callback(PERMISSIONS.has(permission)));
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => PERMISSIONS.has(permission));
  registerLibraryIpc();
  registerDriveIpc();
  createWindow();
  showAsAsked(win);
  pollDrive();
});

app.on("window-all-closed", () => app.quit());
