// Electron main process for the JV-2080 editor: one window with Web MIDI (SysEx included) granted to our own page,
// and the patch library's file access (IPC handlers below, exposed to the page by preload.cjs; after the TB-3's).
const { app, BrowserWindow, dialog, ipcMain, Menu, session, shell } = require("electron");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const { oneInstance, showAsAsked } = require("@synth-editors/editor-window");
const { keepWindowState, loadWindowState } = require("@synth-editors/window-state");

const PERMISSIONS = new Set(["midi", "midiSysex"]);
const APP_NAME = "JV-2080 Editor";
const ICON = path.join(__dirname, "..", "build", "icon.png"); // dev only: a packaged app has its own (package.json build)

// The app's name in the menu bar, the Dock and About, in dev too (a packaged app takes it from build.productName).
// Settings stay where they were, under the package's name, so a dev run keeps its ports, library and session.
const userData = app.getPath("userData");
app.setName(APP_NAME);
app.setPath("userData", userData);
const KINDS = { ".syx": "patch", ".jvset": "set", ".jvperf": "performance" };
const LIBRARY_EXTS = new Set([".syx", ".jvset", ".jvperf"]);

// End-to-end tests set this to keep the window off screen and out of the Dock, painting as if it were shown.
const HIDDEN = process.env.E2E_HIDDEN === "1";
// One instance per profile: the H12 app opening this editor again (on its editor screen) goes to the running one.
// The tests run with their own profiles, and without the lock.
const FIRST = HIDDEN || oneInstance(() => win);

// Dev builds open a DevTools port on localhost, so a test script (or Claude) can drive the editor and read its MIDI
// log (console.debug) while the JV is connected: chromium.connectOverCDP("http://127.0.0.1:9230").
if (process.env.VITE_DEV_SERVER_URL) {
  app.commandLine.appendSwitch("remote-debugging-port", "9230");
  app.commandLine.appendSwitch("remote-debugging-address", "127.0.0.1");
}

let win = null;

function createWindow() {
  const remember = !HIDDEN; // the tests leave the window's kept position alone
  const { maximized, ...bounds } = loadWindowState(remember, { width: 1400, height: 900 });
  win = new BrowserWindow({
    ...bounds,
    title: APP_NAME,
    icon: app.isPackaged ? undefined : ICON,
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
  // Stop watching the library with the window gone: a change after that (the tests delete their library as the app
  // closes) would otherwise message a destroyed window and crash.
  win.on("closed", () => {
    win = null;
    clearTimeout(changeTimer);
    watcher?.close();
    watcher = null;
  });
}

// --- Patch library -------------------------------------------------------------------------
// The page names files by paths relative to the library root ("Bass/Acid 1.syx"); every path is
// resolved here and must stay inside the root.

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
  // Finder changes (and our own) refresh the browser; bursts are coalesced.
  watcher = fs.watch(root, { recursive: true }, () => {
    clearTimeout(changeTimer);
    changeTimer = setTimeout(() => win && !win.isDestroyed() && win.webContents.send("lib:changed"), 150);
  });
  return root;
}

// Folders first, then names in natural order ("Patch 2" before "Patch 10").
const byName = (a, b) =>
  (a.kind === "dir" ? 0 : 1) - (b.kind === "dir" ? 0 : 1) ||
  a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });

async function listDir(dir) {
  const entries = await fsp.readdir(dir, { withFileTypes: true });
  const nodes = [];
  for (const e of entries) {
    if (e.name.startsWith(".")) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      nodes.push({ kind: "dir", name: e.name, path: relOf(p), children: await listDir(p) });
    } else if (e.isFile() && LIBRARY_EXTS.has(path.extname(e.name).toLowerCase())) {
      const ext = path.extname(e.name).toLowerCase();
      // Patches are a few hundred bytes: send them along so the page can validate every one.
      const data = ext === ".syx" ? new Uint8Array(await fsp.readFile(p)) : undefined;
      const st = await fsp.stat(p);
      nodes.push({
        kind: KINDS[ext],
        name: e.name,
        path: relOf(p),
        data,
        created: st.birthtimeMs,
        modified: st.mtimeMs,
      });
    }
  }
  return nodes.sort(byName);
}

async function exists(p) {
  return fsp.access(p).then(
    () => true,
    () => false,
  );
}

function registerLibraryIpc() {
  ipcMain.handle("lib:choose", async () => {
    const r = await dialog.showOpenDialog(win, {
      title: "Choose the JV-2080 patch library folder",
      properties: ["openDirectory", "createDirectory"],
    });
    return r.canceled || !r.filePaths[0] ? null : openRoot(r.filePaths[0]);
  });
  ipcMain.handle("lib:open", (_e, dir) => openRoot(dir));
  ipcMain.handle("lib:list", () => listDir(abs("")));
  ipcMain.handle("lib:read", async (_e, rel) => new Uint8Array(await fsp.readFile(abs(rel))));
  ipcMain.handle("lib:write", async (_e, rel, data, overwrite) => {
    const p = abs(rel);
    if (!overwrite && (await exists(p))) throw new Error(`EXISTS: ${rel}`);
    await fsp.writeFile(p, typeof data === "string" ? data : Buffer.from(data));
  });
  ipcMain.handle("lib:rename", async (_e, from, to) => {
    const dest = abs(to);
    if (await exists(dest)) throw new Error(`EXISTS: ${to}`);
    await fsp.rename(abs(from), dest);
  });
  ipcMain.handle("lib:trash", (_e, rel) => shell.trashItem(abs(rel)));
  ipcMain.handle("lib:mkdir", (_e, rel) => fsp.mkdir(abs(rel)));
  ipcMain.handle("lib:rmdir", (_e, rel) => fsp.rmdir(abs(rel))); // empty folders only (undo of new folder)
  ipcMain.handle("lib:reveal", (_e, rel) => shell.showItemInFolder(abs(rel)));
}

// --- USER backups ---------------------------------------------------------------------------
// The JV's USER patches as the editor read them, kept in the app's own folder (not the library, where a file is
// easily deleted): the original, which is written once and never replaced, and what the editor keeps beside it.

const BACKUPS = path.join(userData, "USER backups");
const BACKUP_NAME = /^[\w .-]+\.(syx|json)$/;
const ORIGINAL = /^USER original/;

function backupPath(name) {
  if (typeof name !== "string" || !BACKUP_NAME.test(name) || name.includes("..")) throw new Error(`Not a backup name: ${name}`);
  return path.join(BACKUPS, name);
}

function registerBackupIpc() {
  ipcMain.handle("backup:read", async (_e, name) => {
    const p = backupPath(name);
    return (await exists(p)) ? new Uint8Array(await fsp.readFile(p)) : null;
  });
  ipcMain.handle("backup:write", async (_e, name, data) => {
    const p = backupPath(name);
    if (ORIGINAL.test(name) && (await exists(p))) throw new Error(`EXISTS: ${name}`);
    await fsp.mkdir(BACKUPS, { recursive: true });
    const tmp = `${p}.tmp`;
    await fsp.writeFile(tmp, typeof data === "string" ? data : Buffer.from(data));
    await fsp.rename(tmp, p);
  });
  ipcMain.handle("backup:reveal", async () => {
    await fsp.mkdir(BACKUPS, { recursive: true });
    await shell.openPath(BACKUPS);
  });
}

// The standard menus, with Settings… (⌘,) in the app menu on the Mac and in File on Windows. The page opens its
// settings window when told (preload.cjs onSettings).
function buildMenu() {
  const settings = {
    label: "Settings…",
    accelerator: "CmdOrCtrl+,",
    click: () => win && !win.isDestroyed() && win.webContents.send("app:settings"),
  };
  const mac = process.platform === "darwin";
  const appMenu = {
    label: app.name,
    submenu: [
      { role: "about" }, { type: "separator" }, settings, { type: "separator" }, { role: "services" },
      { type: "separator" }, { role: "hide" }, { role: "hideOthers" }, { role: "unhide" }, { type: "separator" },
      { role: "quit" },
    ],
  };
  const fileMenu = mac ? { role: "fileMenu" } : { label: "File", submenu: [settings, { type: "separator" }, { role: "quit" }] };
  const menus = [...(mac ? [appMenu] : []), fileMenu, { role: "editMenu" }, { role: "viewMenu" }, { role: "windowMenu" }];
  Menu.setApplicationMenu(Menu.buildFromTemplate(menus));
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
  else if (!app.isPackaged) app.dock?.setIcon(ICON);
  app.setAboutPanelOptions({ applicationName: APP_NAME, credits: "Patch editor and librarian for the Roland JV-2080. BC Modular." });
  buildMenu();
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => callback(PERMISSIONS.has(permission)));
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => PERMISSIONS.has(permission));
  registerLibraryIpc();
  registerBackupIpc();
  createWindow();
  showAsAsked(win);
});

app.on("window-all-closed", () => app.quit());
