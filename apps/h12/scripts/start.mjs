// Launch Electron on the built app (npm start builds it first); Ctrl-C handled by scripts/electron.mjs.
import { runElectron } from "./electron.mjs";

runElectron({}, (code) => process.exit(code));
