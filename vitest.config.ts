// Unit tests (`npm test`). Test files share workers, which is what keeps the run under a second: a test file must
// leave nothing behind for the next (fake timers back to real, mocks restored, servers stopped).
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { isolate: false, pool: "threads" },
});
