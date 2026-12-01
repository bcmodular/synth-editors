// Start the Vite dev server, then launch Electron pointed at it (Ctrl-C handled by scripts/electron.mjs).
import { createServer } from "vite";
import { runElectron } from "./electron.mjs";

const server = await createServer({ configFile: new URL("../vite.config.ts", import.meta.url).pathname });
await server.listen();
const url = server.resolvedUrls?.local[0];
if (!url) throw new Error("Vite dev server has no local URL");

runElectron({ VITE_DEV_SERVER_URL: url }, async (code) => {
  await server.close();
  process.exit(code);
});
