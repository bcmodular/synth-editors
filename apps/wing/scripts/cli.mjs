// npm run wing:set, npm run wing:setup: runs src/cli/<name>.ts with the arguments after it. Vite loads the app's
// TypeScript as the app does.
import { fileURLToPath } from "node:url";
import { runnerImport } from "vite";

const [name, ...args] = process.argv.slice(2);
const { module } = await runnerImport(fileURLToPath(new URL(`../src/cli/${name}.ts`, import.meta.url)), { configFile: false, logLevel: "error" });
const { out, code } = await module.run(args, process.env.WING_HOST);
for (const line of out) console.log(line);
process.exit(code);
