// For the editors' main processes (TB-3, JV-2080, SP-404, S-1; editors.json beside this lists them, for the H12 app
// and the packaging scripts): one instance per profile, and the window shown on the
// screen another app asks for. The H12 app opens an editor with --show-on=<part of a display's name> (its editor
// screen, the Iiyama); if the editor is already running, Electron hands that launch's arguments to the running one
// (second-instance), which moves its window there and comes to the front.
const { app, screen } = require("electron");

const FLAG = "--show-on=";

// The screen asked for in a launch's arguments, if any.
const screenAsked = (argv) => argv.find((a) => a.startsWith(FLAG))?.slice(FLAG.length) || undefined;

const displayNamed = (name) =>
  screen.getAllDisplays().find((d) => (d.label ?? "").toLowerCase().includes(name.toLowerCase()));

const AFTER_FULL_SCREEN_MS = 700; // macOS puts the window back in its old place for a moment after full screen

function fill(win, display) {
  if (win.isDestroyed()) return;
  win.unmaximize();
  win.setBounds(display.workArea);
}

// A window in full screen can't be moved: it leaves full screen first (an animation), then goes.
function fillFromFullScreen(win, display) {
  win.once("leave-full-screen", () => setTimeout(fill, AFTER_FULL_SCREEN_MS, win, display));
  win.setFullScreen(false);
}

// Fills the named screen's work area (when it's connected) with the window, and brings it to the front.
function showOn(win, name) {
  if (!win || win.isDestroyed()) return;
  const display = name ? displayNamed(name) : undefined;
  if (display) (win.isFullScreen() ? fillFromFullScreen : fill)(win, display);
  if (win.isMinimized()) win.restore();
  win.show();
  app.focus({ steal: true });
  win.focus();
}

// Takes this profile's single-instance lock. False when another instance has it: this launch's arguments have gone
// to that one, and this one quits. `windowOf` gives the window to show when another launch asks.
function oneInstance(windowOf) {
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return false;
  }
  app.on("second-instance", (_e, argv) => showOn(windowOf(), screenAsked(argv)));
  return true;
}

// Once the window is made: shows it where this launch asked, if it asked.
function showAsAsked(win) {
  const name = screenAsked(process.argv);
  if (name) showOn(win, name);
}

module.exports = { oneInstance, showAsAsked, showOn, screenAsked };
