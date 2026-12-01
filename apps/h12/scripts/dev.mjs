// Start the Vite dev server, then launch Electron pointed at it.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { createServer } from "vite";

const require = createRequire(import.meta.url);
const server = await createServer({ configFile: new URL("../vite.config.ts", import.meta.url).pathname });
await server.listen();
const url = server.resolvedUrls?.local[0];
if (!url) throw new Error("Vite dev server has no local URL");

// Ctrl-C has to reach Electron's main process once, and only it: Electron turns the first SIGINT into a normal quit,
// which blanks the AJAZZ deck first (electron/main.cjs), but a second one kills it at once, and Ctrl-C in the terminal
// reaches this script twice (from the terminal, and again from npm). So Electron runs in a process group of its own
// (the terminal's Ctrl-C doesn't reach it or its helper processes), and this script passes on the first signal only.
// It exits when Electron has.
const electron = spawn(require("electron"), ["."], {
  stdio: "inherit",
  detached: true,
  env: { ...process.env, VITE_DEV_SERVER_URL: url },
});
let stopping = false;
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    if (!stopping) electron.kill("SIGINT");
    stopping = true;
  });
}
electron.on("exit", async (code) => {
  await server.close();
  process.exit(code ?? 0);
});
