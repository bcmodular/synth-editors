// npm run wing:set [-- <setting> <value>]: see src/cli/set.ts. Vite loads the app's TypeScript as the app does.
import { fileURLToPath } from "node:url";
import { runnerImport } from "vite";

const { module } = await runnerImport(fileURLToPath(new URL("../src/cli/set.ts", import.meta.url)), { configFile: false, logLevel: "error" });
const { out, code } = await module.run(process.argv.slice(2), process.env.WING_HOST);
for (const line of out) console.log(line);
process.exit(code);
