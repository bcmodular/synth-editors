// Against a real backup from our S-1, if one is in fixtures/local/s1/ (never committed: it holds Roland's factory
// patterns). Skipped when it isn't there.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PARAMS } from "./params";
import { drawWave, parsePrm, patternOfFile } from "./prm";

const DIR = path.resolve(import.meta.dirname, "../../../../fixtures/local/s1");
const backups = existsSync(DIR) ? readdirSync(DIR).map((d) => path.join(DIR, d)) : [];

describe.skipIf(!backups.length)("real S-1 backups", () => {
  for (const dir of backups) {
    it(`reads every pattern in ${path.basename(dir)}`, () => {
      const files = readdirSync(dir).filter((f) => patternOfFile(f) !== undefined);
      expect(files).toHaveLength(64);
      for (const f of files) {
        const p = parsePrm(readFileSync(path.join(dir, f), "latin1"));
        for (const param of PARAMS) {
          const v = p.values[param.key];
          expect(v, `${f} ${param.key}`).toBeDefined();
          expect(v, `${f} ${param.key} = ${v}`).toBeGreaterThanOrEqual(param.min);
          expect(v, `${f} ${param.key} = ${v}`).toBeLessThanOrEqual(param.max);
        }
        expect(drawWave(p.values).every((x) => x >= -100 && x <= 100), `${f} draw wave`).toBe(true);
        expect(p.steps).toHaveLength(64);
      }
    });
  }
});
