// Moving the keys to a synth from the window, for the end-to-end tests: chosen on the left deck, then Keys → here on
// the right one.
import { expect, type Page } from "@playwright/test";

// A synth's key on the left deck in the window, and Keys → here for it on the right one.
export const synthKey = (page: Page, name: string) =>
  page.getByRole("group", { name: "Left deck keys" }).getByRole("button", { name: new RegExp(`^${name} `) });
const keysHere = (page: Page, name: string) =>
  page.getByRole("group", { name: "Right deck keys" }).getByRole("button", { name: new RegExp(`^Keys (to|play) ${name}`) });

// Chooses a synth on the left deck and presses Keys → here on the right, from the window (the Launchkey and the
// pedal move to it, unless they play it already). Doesn't wait for the H12.
export async function pressKeysTo(page: Page, name: string): Promise<void> {
  await synthKey(page, name).click();
  await keysHere(page, name).click();
}

// The same, and waits until the H12 has been read back with the keys on the synth.
export async function keysTo(page: Page, name: string): Promise<void> {
  await pressKeysTo(page, name);
  await expect(keysHere(page, name)).toHaveAttribute("aria-pressed", "true");
}
