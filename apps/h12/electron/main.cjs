// Electron main process for the H12 target switcher: one window (its position remembered), with Web MIDI and SysEx
// granted to our own page. All H12 traffic goes through Web MIDI in the renderer (src/hub/). The AJAZZ deck goes
// through WebHID in the renderer too (src/deck/): granted here, for the known decks only, with no picker; with two,
// each is handed over as left or right by its serial number (deckRoles.cjs). The Wing Rack is reached from here, over
// UDP (wing.cjs), and Reaper over its web remote (reaper.cjs), for the deck's Playback keys.
const { app, BrowserWindow, ipcMain, session } = require("electron");
const path = require("node:path");
const { deckRoles } = require("./deckRoles.cjs");
const { openEditor } = require("./editors.cjs");
const { keepWindowState, loadWindowState } = require("@synth-editors/window-state");
const { reaperRemote } = require("./reaper.cjs");
const { wingRelay } = require("./wing.cjs");

// End-to-end tests set this so the app can never reach the real H12: MIDI is refused, and the tests' fake Web MIDI
// (e2e/fakeH12.ts) stands in for it.
const NO_REAL_MIDI = process.env.H12_NO_REAL_MIDI === "1";
// They also set this to keep the window off screen and out of the Dock, painting as if it were shown.
const HIDDEN = process.env.E2E_HIDDEN === "1";
const PERMISSIONS = new Set(["midi", "midiSysex", "hid"]);
// The decks src/core/deckProtocol.ts knows (vendor ID, product IDs). Kept in step with DECKS there.
const DECKS = [
  { vendorId: 0x0300, productIds: [0x1010, 0x3010, 0x1020, 0x3011] },
  { vendorId: 0x5548, productIds: [0x6674, 0x6670] },
];
const isDeck = (d) => DECKS.some((k) => k.vendorId === d.vendorId && k.productIds.includes(d.productId));
// Tests set this to save downloads (the dump's JSON) there, with no save dialog.
const DOWNLOAD_DIR = process.env.H12_DOWNLOAD_DIR;

let win = null;

// Dev builds open a DevTools port on localhost, so a script (or Claude) can read the page's deck log ([decks]).
if (process.env.VITE_DEV_SERVER_URL) {
  app.commandLine.appendSwitch("remote-debugging-port", "9232");
  app.commandLine.appendSwitch("remote-debugging-address", "127.0.0.1");
}

// Quitting blanks the AJAZZ deck first (src/deck/hidDeck.ts › blank), so it doesn't keep showing the last keys: the
// page is asked to, and the app quits when it's done or after BLANK_MS, whichever comes first. Closing the window,
// Cmd+Q, and Ctrl-C or kill in the terminal all go this way (Electron turns the first SIGINT or SIGTERM into a quit,
// so before-quit; scripts/dev.mjs passes Ctrl-C on once); a crash or kill -9 can't.
const BLANK_MS = 800;
let quitting = false;

async function blankDeck() {
  if (!win || win.isDestroyed()) return;
  const blank = win.webContents.executeJavaScript("window.__h12BlankDeck?.()", true).catch(() => "gone");
  const done = await Promise.race([blank, new Promise((r) => setTimeout(() => r("late"), BLANK_MS))]);
  if (done === true) console.log("Blanked the AJAZZ deck.");
  else if (done === "late") console.warn("The AJAZZ deck wasn't blanked in time.");
  else if (done === "gone") console.warn("Couldn't blank the AJAZZ deck: the app's page had already gone.");
}

async function quitAfterBlanking() {
  if (quitting) return;
  quitting = true;
  await blankDeck();
  app.quit();
}

// Holds a close or quit until the deck is blank, then lets it go ahead.
function holdForBlank(event) {
  if (quitting) return;
  event.preventDefault();
  void quitAfterBlanking();
}

function createWindow() {
  const remember = !NO_REAL_MIDI; // the tests leave the user's window position alone
  const { maximized, ...bounds } = loadWindowState(remember);
  win = new BrowserWindow({
    ...bounds,
    title: "H12 Target Switcher",
    backgroundColor: "#121214",
    autoHideMenuBar: process.platform !== "darwin",
    show: false,
    // Not throttled in the background: the decks and the clock forwarder work with the window covered, and a page
    // seen as hidden had its images held back (src/deck/logos.ts).
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), backgroundThrottling: false },
  });
  // macOS caps a new window's size at the main display's: on a taller display the saved height was lost. Set again
  // once the window exists, it's kept (moved up only if it would run off that display).
  win.setBounds(bounds);
  if (maximized) win.maximize();
  if (!HIDDEN) win.show();
  win.on("close", holdForBlank);
  keepWindowState(win, remember);
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) win.loadURL(devUrl);
  else win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
}

app.whenReady().then(() => {
  if (HIDDEN) app.dock?.hide();
  const allowed = (permission) => !NO_REAL_MIDI && PERMISSIONS.has(permission);
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => callback(allowed(permission)));
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => allowed(permission));
  // WebHID: the known decks only, granted without asking (the tests never reach a real one), and requestDevice()
  // picks a known deck without showing a chooser: the only one, or the left or right one as the page asked.
  const roles = deckRoles(path.join(app.getPath("userData"), "deck-roles.json"));
  // requestDevice() needs a user gesture: the page's request runs as one (src/mainProcess.ts › takeDeck).
  ipcMain.handle("deck:take", async (e, role) => {
    roles.want(role);
    await e.sender.executeJavaScript("window.__h12TakeDeck?.()", true);
  });
  ipcMain.handle("deck:swap", () => roles.swap());
  // The Wing Rack, for the Playback keys: found on the network, and OSC packets relayed (wing.cjs).
  const wing = wingRelay({ offline: NO_REAL_MIDI, toPage: (bytes) => {
    if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) win.webContents.send("wing:message", bytes);
  } });
  ipcMain.handle("wing:find", () => wing.find());
  ipcMain.on("wing:send", (_e, packets) => wing.send(packets));
  app.on("will-quit", () => wing.close());
  // Reaper, which switches the synth's tracks to their recording as the Wing switches its channel (reaper.cjs).
  const reaper = reaperRemote({ offline: NO_REAL_MIDI });
  ipcMain.handle("reaper:ask", (_e, host, path) => reaper.ask(host, path));
  ipcMain.handle("editor:open", (_e, id) => (NO_REAL_MIDI ? "Not from the tests" : openEditor(id)));
  session.defaultSession.setDevicePermissionHandler((d) => !NO_REAL_MIDI && d.deviceType === "hid" && isDeck(d.device));
  session.defaultSession.on("select-hid-device", (event, details, callback) => {
    event.preventDefault();
    const decks = details.deviceList.filter(isDeck);
    const picked = NO_REAL_MIDI ? "" : roles.pick(decks);
    console.log(`[decks] select-hid-device: ${details.deviceList.length} devices, ${decks.length} decks, handed over "${picked}"`);
    callback(picked);
  });
  // A download (Save JSON) asks where to save, starting in Downloads.
  session.defaultSession.on("will-download", (_e, item) => {
    const name = item.getFilename();
    if (DOWNLOAD_DIR) item.setSavePath(path.join(DOWNLOAD_DIR, name));
    else item.setSaveDialogOptions({ defaultPath: path.join(app.getPath("downloads"), name) });
  });
  createWindow();
});

app.on("window-all-closed", () => app.quit());
app.on("before-quit", holdForBlank);
