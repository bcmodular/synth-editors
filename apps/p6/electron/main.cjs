// Electron main process for the P-6 editor (docs/p6-design.md): one window with Web MIDI and audio-only input granted
// to our own page, and the file access the page needs (IPC handlers below, exposed by preload.cjs as window.p6Files):
// picking audio files, reading and writing sample sets, and writing banks to the P-6's drive in storage mode.
const { app, BrowserWindow, dialog, ipcMain, Menu, session } = require("electron");
const fsp = require("node:fs/promises");
const path = require("node:path");

const PERMISSIONS = new Set(["midi", "midiSysex"]);
const APP_NAME = "P-6 Editor";
const AUDIO_EXTS = new Set([".wav", ".wave", ".mp3", ".aif", ".aiff", ".flac", ".m4a"]);
const BANKS = "ABCDEFGH";
const PADS = 6;

const userData = app.getPath("userData");
app.setName(APP_NAME);
app.setPath("userData", userData);

// End-to-end tests keep the window off screen and out of the Dock, stand a folder in for the P-6's drive
// (P6_DRIVE), and answer the native dialogs with a fixed path (P6_PICK): a folder, or for audio files, a folder whose
// audio files are picked.
const HIDDEN = process.env.E2E_HIDDEN === "1";
const TEST_DRIVE = process.env.P6_DRIVE;
const TEST_PICK = process.env.P6_PICK;

// Dev builds open a DevTools port, so a script (or Claude) can drive the editor: connectOverCDP("http://127.0.0.1:9231").
if (process.env.VITE_DEV_SERVER_URL) {
  app.commandLine.appendSwitch("remote-debugging-port", "9231");
  app.commandLine.appendSwitch("remote-debugging-address", "127.0.0.1");
}

let win = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1500,
    height: 950,
    title: APP_NAME,
    backgroundColor: "#121214",
    autoHideMenuBar: process.platform !== "darwin",
    show: !HIDDEN,
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), backgroundThrottling: !HIDDEN },
  });
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) win.loadURL(devUrl);
  else win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  win.on("closed", () => {
    win = null;
  });
}

// A child of `dir` whose name matches `name` ignoring case (FAT volumes may show IMPORT as "import"), or null.
async function childCi(dir, name) {
  const entries = await fsp.readdir(dir, { withFileTypes: true }).catch(() => []);
  const hit = entries.find((e) => e.isDirectory() && e.name.toLowerCase() === name.toLowerCase());
  return hit ? path.join(dir, hit.name) : null;
}

// --- Audio files and sample sets ------------------------------------------------------------

async function pickFolder(title, save) {
  if (TEST_PICK) return TEST_PICK;
  const props = save ? ["openDirectory", "createDirectory"] : ["openDirectory"];
  const r = await dialog.showOpenDialog(win, { title, properties: props });
  return r.canceled ? null : (r.filePaths[0] ?? null);
}

async function pickAudioPaths() {
  if (TEST_PICK) {
    const names = (await fsp.readdir(TEST_PICK)).filter((n) => AUDIO_EXTS.has(path.extname(n).toLowerCase())).sort();
    return names.map((n) => path.join(TEST_PICK, n));
  }
  const r = await dialog.showOpenDialog(win, {
    title: "Choose samples",
    properties: ["openFile", "multiSelections"],
    filters: [{ name: "Audio", extensions: [...AUDIO_EXTS].map((e) => e.slice(1)) }],
  });
  return r.canceled ? [] : r.filePaths;
}

const readNamed = async (p) => ({ name: path.basename(p), data: new Uint8Array(await fsp.readFile(p)) });

// A set folder holds set.json and the audio it names; only plain file names are accepted, so nothing outside the
// folder is read or written.
function inside(dir, name) {
  if (name !== path.basename(name) || name.startsWith(".")) throw new Error(`Bad file name in set: ${name}`);
  return path.join(dir, name);
}

async function readSet(dir) {
  const json = await fsp.readFile(path.join(dir, "set.json"), "utf8");
  const names = (JSON.parse(json).pads ?? []).map((p) => p?.file).filter(Boolean);
  const files = await Promise.all([...new Set(names)].map(async (n) => ({ name: n, data: new Uint8Array(await fsp.readFile(inside(dir, n))) })));
  return { dir, json, files };
}

async function writeSet(dir, json, files) {
  await fsp.mkdir(dir, { recursive: true });
  for (const f of files) await fsp.writeFile(inside(dir, f.name), Buffer.from(f.data));
  await fsp.writeFile(path.join(dir, "set.json"), json);
  return dir;
}

// --- The P-6's drive ------------------------------------------------------------------------
// In storage mode the P-6 mounts as a drive holding IMPORT/BANK_A … BANK_H/PAD_1 … PAD_6 (the manual's
// layout, seen on our P-6). Only audio and .PRM files inside IMPORT's pad folders are ever replaced or deleted.

async function findDrive() {
  const roots = TEST_DRIVE ? [TEST_DRIVE] : (await fsp.readdir("/Volumes").catch(() => [])).map((v) => path.join("/Volumes", v));
  for (const root of roots) {
    const imp = await childCi(root, "IMPORT");
    if (imp) return { root, importDir: imp, name: path.basename(root) };
  }
  return null;
}

const PAD_FILE = /\.(wav|wave|prm)$/i;

async function clearPadFolder(dir) {
  const names = await fsp.readdir(dir).catch(() => []);
  for (const n of names) if (PAD_FILE.test(n)) await fsp.unlink(path.join(dir, n));
}

async function padFolder(importDir, bank, pad, create) {
  const bankName = `BANK_${BANKS[bank]}`;
  const padName = `PAD_${pad + 1}`;
  const bankDir = (await childCi(importDir, bankName)) ?? path.join(importDir, bankName);
  const dir = (await childCi(bankDir, padName)) ?? path.join(bankDir, padName);
  if (create) await fsp.mkdir(dir, { recursive: true });
  return dir;
}

function checkPadIndex(bank, pad) {
  if (!Number.isInteger(bank) || bank < 0 || bank >= BANKS.length) throw new Error(`Bad bank ${bank}`);
  if (!Number.isInteger(pad) || pad < 0 || pad >= PADS) throw new Error(`Bad pad ${pad}`);
}

// Write the chosen banks: each pad's folder is emptied of audio and .PRM files, then given the new file.
async function writeBanks({ banks, files, clearEmpty }) {
  const drive = await findDrive();
  if (!drive) throw new Error("The P-6 drive isn't mounted (hold SAMPLING while switching the P-6 on)");
  let written = 0;
  for (const bank of banks) {
    for (let pad = 0; pad < PADS; pad++) {
      checkPadIndex(bank, pad);
      const file = files.find((f) => f.bank === bank && f.pad === pad);
      if (!file && !clearEmpty) continue;
      const dir = await padFolder(drive.importDir, bank, pad, Boolean(file));
      await clearPadFolder(dir);
      if (!file) continue;
      await fsp.writeFile(inside(dir, file.name), Buffer.from(file.data));
      written++;
    }
  }
  return { written, drive: drive.root };
}

// A granular set (.p6set, JSON) through the native open and save dialogs.
async function openJson() {
  if (TEST_PICK) {
    const name = (await fsp.readdir(TEST_PICK)).find((n) => n.endsWith(".p6set"));
    return name ? { path: path.join(TEST_PICK, name), text: await fsp.readFile(path.join(TEST_PICK, name), "utf8") } : null;
  }
  const r = await dialog.showOpenDialog(win, { title: "Open a granular set", filters: [{ name: "P-6 granular set", extensions: ["p6set"] }] });
  const p = r.canceled ? null : r.filePaths[0];
  return p ? { path: p, text: await fsp.readFile(p, "utf8") } : null;
}

async function saveJson(file, defaultName, text) {
  let p = file;
  if (!p && TEST_PICK) p = path.join(TEST_PICK, `${defaultName}.p6set`);
  if (!p) {
    const r = await dialog.showSaveDialog(win, { title: "Save the granular set", defaultPath: `${defaultName}.p6set`, filters: [{ name: "P-6 granular set", extensions: ["p6set"] }] });
    p = r.canceled ? null : r.filePath;
  }
  if (!p) return null;
  await fsp.writeFile(p, text);
  return p;
}

function registerIpc() {
  ipcMain.handle("json:open", () => openJson());
  ipcMain.handle("json:save", (_e, file, defaultName, text) => saveJson(file, defaultName, text));
  ipcMain.handle("audio:pick", async () => Promise.all((await pickAudioPaths()).map(readNamed)));
  ipcMain.handle("set:open", async () => {
    const dir = await pickFolder("Open a sample set folder", false);
    return dir ? readSet(dir) : null;
  });
  ipcMain.handle("set:read", (_e, dir) => readSet(dir));
  ipcMain.handle("set:save", async (_e, dir, json, files) => {
    const target = dir ?? (await pickFolder("Save the sample set in a folder", true));
    return target ? writeSet(target, json, files) : null;
  });
  ipcMain.handle("drive:find", () => findDrive());
  ipcMain.handle("drive:write", (_e, job) => writeBanks(job));
}

function buildMenu() {
  const mac = process.platform === "darwin";
  const appMenu = { role: "appMenu", label: APP_NAME };
  const menus = [...(mac ? [appMenu] : []), { role: "fileMenu" }, { role: "editMenu" }, { role: "viewMenu" }, { role: "windowMenu" }];
  Menu.setApplicationMenu(Menu.buildFromTemplate(menus));
}

app.whenReady().then(() => {
  if (HIDDEN) app.dock?.hide();
  app.setAboutPanelOptions({ applicationName: APP_NAME, credits: "Sample manager and granular editor for the Roland P-6. BC Modular." });
  buildMenu();
  // Audio-only media is the meter listening to the P-6's USB audio (never the camera).
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback, details) => {
    const types = details.mediaTypes ?? [];
    const audioOnly = permission === "media" && types.length > 0 && types.every((t) => t === "audio");
    callback(PERMISSIONS.has(permission) || audioOnly);
  });
  session.defaultSession.setPermissionCheckHandler(
    (_wc, permission, _origin, details) => PERMISSIONS.has(permission) || (permission === "media" && details.mediaType === "audio"),
  );
  registerIpc();
  createWindow();
});

app.on("window-all-closed", () => app.quit());
