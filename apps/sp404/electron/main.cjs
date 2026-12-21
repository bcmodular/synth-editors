// Electron main process for SP40MORE, the SP-404 MK2 editor: one window (its position remembered), Web MIDI, Web
// Serial and audio input granted to our own page, the FX library file, and a capture log the page appends to
// (exposed by preload.cjs).
const { app, BrowserWindow, ipcMain, session, shell } = require("electron");
const fsp = require("node:fs/promises");
const path = require("node:path");
const { oneInstance, showAsAsked } = require("@synth-editors/editor-window");
const { registerLibraryIpc } = require("./library.cjs");
const { keepWindowState, loadWindowState } = require("@synth-editors/window-state");

const PERMISSIONS = new Set(["midi", "midiSysex", "serial"]);
// The SP-404 MK2's vendor serial port. Electron reports USB ids as strings; accept hex or decimal.
const SP404 = { vendorId: 0x0582, productId: 0x02e7 };
// Gitignored: a capture holds the user's sample names. Copy what tests need into fixtures by hand.
const CAPTURE_DIR = path.resolve(__dirname, "..", "..", "..", "fixtures", "local", "sp404-captures");

// End-to-end tests set this so the app can never reach a real SP-404: no serial port is offered or granted.
const NO_REAL_SERIAL = process.env.SP404_NO_REAL_SERIAL === "1";
// They also set this to keep the window off screen and out of the Dock, painting as if it were shown.
const HIDDEN = process.env.E2E_HIDDEN === "1";
// One instance per profile: the H12 app opening this editor again (on its editor screen) goes to the running one.
// The tests run with their own profiles, and without the lock.
const FIRST = HIDDEN || oneInstance(() => win);

// The app icon (scripts/icon.cjs renders it): public/ in development, copied into dist/ by Vite for the build.
const ICON = path.join(__dirname, "..", process.env.VITE_DEV_SERVER_URL ? "public" : "dist", "icon.png");

let win = null;
let captureFile = null;

function createWindow() {
  const remember = !NO_REAL_SERIAL; // the tests leave the user's window position alone
  const { maximized, ...bounds } = loadWindowState(remember, { width: 1400, height: 900 });
  win = new BrowserWindow({
    ...bounds,
    title: "SP40MORE",
    icon: ICON, // Windows and Linux; macOS takes the bundle's icon (build/icon.icns)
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
}

const sameId = (reported, wanted) =>
  reported !== undefined && (parseInt(reported, 16) === wanted || parseInt(reported, 10) === wanted);

const isSp404 = (port) => sameId(port.vendorId, SP404.vendorId) && sameId(port.productId, SP404.productId);

// navigator.serial.requestPort() has no chooser in Electron: pick the SP-404, else refuse.
function registerSerialChooser() {
  session.defaultSession.on("select-serial-port", (event, ports, _wc, callback) => {
    event.preventDefault();
    console.log("Serial ports:", ports.map((p) => `${p.portName} ${p.vendorId}:${p.productId} ${p.displayName ?? ""}`));
    callback(NO_REAL_SERIAL ? "" : (ports.find(isSp404)?.portId ?? ""));
  });
}

function registerCaptureIpc() {
  ipcMain.handle("capture:start", async () => {
    await fsp.mkdir(CAPTURE_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    captureFile = path.join(CAPTURE_DIR, `serial-${stamp}.log`);
    await fsp.writeFile(captureFile, `# SP-404 MK2 serial capture ${new Date().toISOString()}\n`);
    return captureFile;
  });
  ipcMain.handle("capture:append", (_e, lines) => (captureFile ? fsp.appendFile(captureFile, lines) : undefined));
  ipcMain.handle("capture:reveal", () => captureFile && shell.showItemInFolder(captureFile));
}

app.whenReady().then(() => {
  if (!FIRST) return; // quitting: another instance has it
  if (HIDDEN) app.dock?.hide();
  else if (!app.isPackaged) app.dock?.setIcon(ICON); // in development the Dock would show Electron's icon
  // Audio-only media is the scopes listening to the SP-404's USB audio (never the camera).
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback, details) => {
    const types = details.mediaTypes ?? [];
    const audioOnly = permission === "media" && types.length > 0 && types.every((t) => t === "audio");
    callback(PERMISSIONS.has(permission) || audioOnly);
  });
  session.defaultSession.setPermissionCheckHandler(
    (_wc, permission, _origin, details) =>
      (PERMISSIONS.has(permission) && !(NO_REAL_SERIAL && permission === "serial")) ||
      (permission === "media" && details.mediaType === "audio"),
  );
  session.defaultSession.setDevicePermissionHandler(
    (details) => !NO_REAL_SERIAL && details.deviceType === "serial" && isSp404(details.device),
  );
  registerSerialChooser();
  registerCaptureIpc();
  registerLibraryIpc(() => win);
  createWindow();
  showAsAsked(win);
});

app.on("window-all-closed", () => app.quit());
