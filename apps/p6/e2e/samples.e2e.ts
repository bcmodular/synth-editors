// The sample side: loading files onto pads, export settings and the length limit, Banks → P-6 onto the stand-in drive,
// and sample sets.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { decodeWav16 } from "../src/core/render";
import { finish, start, type P6App } from "./p6";

let t: P6App | undefined;
test.afterEach(async () => finish(t));

const pad = (t: P6App, label: string) => t.page.getByTestId(`pad-${label}`);

async function loadTwo(t: P6App) {
  await pad(t, "A1").getByRole("button", { name: "LOAD" }).click();
  await expect(pad(t, "A1")).toContainText("A1 · a tone");
  await expect(pad(t, "A2")).toContainText("A2 · b tone");
}

test("loads files onto pads and warns when one is too long", async () => {
  t = await start();
  await loadTwo(t);
  await expect(pad(t, "A2")).toContainText("over the limit"); // 8 s stereo at 44.1 kHz holds 2.95 s
  await pad(t, "A2").click();
  await t.page.getByRole("radiogroup", { name: "Channels" }).getByRole("radio", { name: "MONO" }).click();
  await t.page.getByRole("radiogroup", { name: "Rate" }).getByRole("radio", { name: "11.025" }).click();
  await expect(pad(t, "A2")).not.toContainText("over the limit");
  await expect(pad(t, "A2")).toContainText("MONO");
});

test("writes banks to the P-6's IMPORT folder at each pad's rate", async () => {
  t = await start();
  await loadTwo(t);
  await pad(t, "A1").click();
  await t.page.getByRole("radiogroup", { name: "Rate" }).getByRole("radio", { name: "22.05" }).click();
  await t.page.getByRole("button", { name: "BANKS → P-6" }).click();
  await expect(t.page.getByTestId("transfer")).toContainText(t.drive);
  await t.page.getByRole("button", { name: "WRITE 1 BANK" }).click();
  await expect(t.page.getByTestId("samples-status")).toContainText("Wrote 2 pads");
  const dir = path.join(t.drive, "IMPORT", "BANK_A", "PAD_1");
  expect(await readdir(dir)).toEqual(["a tone.WAV"]);
  const wav = decodeWav16(new Uint8Array(await readFile(path.join(dir, "a tone.WAV"))));
  expect(wav.rate).toBe(22050);
  expect(wav.channels).toHaveLength(2);
  expect(Math.abs(wav.channels[0]!.length - 22050)).toBeLessThan(2);
});

test("says when the P-6's drive isn't mounted", async () => {
  t = await start({ mountDrive: false });
  await expect(t.page.getByTestId("drive-status")).toContainText("not mounted");
  await t.page.getByRole("button", { name: "BANKS → P-6" }).click();
  await expect(t.page.getByRole("button", { name: /^WRITE/ })).toBeDisabled();
});

test("saves a sample set to a folder and opens it again", async () => {
  t = await start();
  await loadTwo(t);
  await pad(t, "A1").click();
  await t.page.getByRole("button", { name: "+" }).click(); // +100 cents
  await t.page.getByTestId("samples").getByRole("button", { name: "SAVE", exact: true }).click();
  await expect(t.page.getByTestId("samples-status")).toContainText("Saved");
  const set = JSON.parse(await readFile(path.join(t.pick, "set.json"), "utf8"));
  expect(set.pads.map((p: { file: string; pitch: number }) => [p.file, p.pitch])).toEqual([["a tone.wav", 100], ["b tone.wav", 0]]);
  await t.page.getByTestId("samples").getByRole("button", { name: "NEW" }).click();
  await expect(pad(t, "A1")).toContainText("empty");
  await t.page.getByTestId("samples").getByRole("button", { name: "OPEN…" }).click();
  await expect(pad(t, "A1")).toContainText("+100 c");
});

test("the meter listens to the chosen audio input", async () => {
  t = await start();
  await expect(t.page.getByTestId("meter")).toContainText("No P-6 audio");
  const fake = await t.page.getByLabel("Audio input").locator("option").nth(1).textContent();
  await t.page.getByLabel("Audio input").selectOption({ label: fake! });
  await expect(t.page.getByTestId("meter")).not.toContainText("No P-6 audio");
});
