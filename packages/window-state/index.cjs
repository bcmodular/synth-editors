// For the apps' main processes (H12, SP-404, X32, Wing): the window's last position and size, kept in the app's user
// data folder and restored at launch. Each app turns it off (`enabled` false) for its end-to-end tests, so a test run
// never moves the user's window. A display can come after the app (DisplayLink's screens, at login): the window then
// opens at the default place, goes to its own when that display arrives, and its position isn't saved in the
// meantime, so the default never replaces it.
const fs = require("node:fs");
const path = require("node:path");
const { app, screen } = require("electron");

const DEFAULT = { width: 900, height: 700 }; // unless the app gives its own
const SAVE_DELAY_MS = 500;

const stateFile = () => path.join(app.getPath("userData"), "window-state.json");

// Restore only bounds that still overlap a display (a monitor may have been unplugged since).
function onSomeDisplay(b) {
  return screen.getAllDisplays().some(({ workArea: a }) =>
    b.x < a.x + a.width && b.x + b.width > a.x && b.y < a.y + a.height && b.y + b.height > a.y);
}

function isBounds(b) {
  return b && ["x", "y", "width", "height"].every((k) => Number.isFinite(b[k])) && b.width > 200 && b.height > 150;
}

// { x, y, width, height, maximized } as saved last time, wherever that is now.
function savedState() {
  try {
    const saved = JSON.parse(fs.readFileSync(stateFile(), "utf8"));
    return isBounds(saved) ? saved : undefined;
  } catch {
    return undefined;
  }
}

// The saved state, if its display is there, or the default size (`size`, for an app with its own).
function loadWindowState(enabled, size = DEFAULT) {
  const saved = enabled ? savedState() : undefined;
  return saved && onSomeDisplay(saved) ? saved : { ...size };
}

// When the saved position's display isn't there yet: moves the window there as soon as it is. True while waiting.
function awaitDisplay(win) {
  const saved = savedState();
  let waiting = !!saved && !onSomeDisplay(saved);
  const arrived = () => {
    if (!waiting || win.isDestroyed() || !onSomeDisplay(saved)) return;
    waiting = false;
    const { maximized, ...bounds } = saved;
    win.setBounds(bounds);
    if (maximized) win.maximize();
  };
  screen.on("display-added", arrived);
  screen.on("display-metrics-changed", arrived);
  win.on("closed", () => {
    screen.off("display-added", arrived);
    screen.off("display-metrics-changed", arrived);
  });
  return () => waiting;
}

// Save the window's normal (unmaximised) bounds as it moves and resizes, and when it closes.
function keepWindowState(win, enabled) {
  if (!enabled) return;
  const waiting = awaitDisplay(win);
  let timer = null;
  const save = () => {
    clearTimeout(timer);
    if (win.isDestroyed() || waiting()) return;
    const state = { ...win.getNormalBounds(), maximized: win.isMaximized() };
    try {
      fs.mkdirSync(path.dirname(stateFile()), { recursive: true });
      fs.writeFileSync(stateFile(), JSON.stringify(state));
    } catch (e) {
      console.warn("Couldn't save the window position:", e);
    }
  };
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(save, SAVE_DELAY_MS);
  };
  for (const event of ["move", "resize", "maximize", "unmaximize"]) win.on(event, later);
  win.on("close", save);
}

module.exports = { loadWindowState, keepWindowState };
