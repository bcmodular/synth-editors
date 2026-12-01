// Starts the app's Electron and passes Ctrl-C on to it once, for scripts/dev.mjs and scripts/start.mjs.
//
// Ctrl-C has to reach Electron's main process once, and only it: Electron turns the first SIGINT into a normal quit,
// which blanks the AJAZZ deck first (electron/main.cjs), but a second one kills it at once, and Ctrl-C in the terminal
// reaches the script twice (from the terminal, and again from npm). So Electron runs in a process group of its own
// (the terminal's Ctrl-C doesn't reach it or its helper processes), and the script passes on the first signal only.

import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const APP = fileURLToPath(new URL("..", import.meta.url));

// Runs Electron on the app with these extra environment variables; calls `exited` with its exit code.
export function runElectron(env, exited) {
  const electron = spawn(require("electron"), ["."], {
    cwd: APP,
    stdio: "inherit",
    detached: true,
    env: { ...process.env, ...env },
  });
  let stopping = false;
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
      if (!stopping) electron.kill("SIGINT");
      stopping = true;
    });
  }
  electron.on("exit", (code) => exited(code ?? 0));
  return electron;
}
