// npm run fake:wing: the fake desk on its own, for trying the app by hand before the real one arrives. Point the app
// at it with `WING_HOST=127.0.0.1:2223 npm run dev:wing`, or type 127.0.0.1:2223 into the address field.
import { FakeWing } from "./fakeWing.ts";

const port = Number(process.env.WING_FAKE_PORT ?? 2223);
const fake = await FakeWing.start({}, port);
console.log(`Fake Wing Rack listening on ${fake.host}. Ctrl-C to stop.`);
process.on("SIGINT", () => void fake.stop().then(() => process.exit(0)));
