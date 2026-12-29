// Opens a synth maker's own app (makersApps.json: SynthTribe, TR Editor, SP-404MKII, OXI App) and has its window put
// on the editor screen; also Reaper, for the DAW key, which stays on its own screen (staysPut). These apps can't be told where to open, so a helper with the Accessibility permission moves
// the window once it's there (native/WindowPlacer.swift): maximised, or centred if it has a fixed size.
const { execFile } = require("node:child_process");
const path = require("node:path");
const { promisify } = require("node:util");
const APPS = require("./makersApps.json");

const run = promisify(execFile);

const isMakersApp = (id) => Object.hasOwn(APPS, id);
const staysPut = (id) => !!APPS[id]?.staysPut;

// Opens the app, or brings it to the front; then places its window on `screenName`, if there is one. `root` is the
// checkout, which has the helper. A message if the app can't be opened.
async function openMakersApp(id, { root, screenName }) {
  const { name, bundle } = APPS[id];
  console.log(`Opening ${name}.`);
  try {
    await run("open", ["-b", bundle]);
  } catch (e) {
    console.warn(`Couldn't open ${name}:`, e.message);
    return `Couldn't open ${name}: is it installed?`;
  }
  if (root && screenName) await placeWindow(name, bundle, { root, screenName });
  return undefined;
}

// The app is open by now: without the helper its window only stays where the app put it.
async function placeWindow(name, bundle, { root, screenName }) {
  try {
    const placer = await require(path.join(root, "scripts", "windowPlacer.cjs")).readyPlacer();
    await run("open", ["-n", "-g", "-a", placer, "--args", bundle, screenName]);
  } catch (e) {
    console.warn(`Couldn't move ${name} to ${screenName}:`, e.message);
  }
}

module.exports = { isMakersApp, openMakersApp, staysPut };
