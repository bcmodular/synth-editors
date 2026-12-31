import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSp404Port, type FakeSp404 } from "../../e2e/fakeSp404";
import { bankVolumeFrame, mixChangeFrame } from "../core/serialMessages";
import { SerialLink } from "../serial/serialLink";
import { POLL_MS, REREAD_EVERY, Sp404Session, type DeviceState } from "./session";

// The session polls on a timer and the fake answers on one: the tests run on a fake clock, stepped until done.
const STEP_MS = 5;
async function until(check: () => boolean) {
  for (let waited = 0; waited < 5000 && !check(); waited += STEP_MS) await vi.advanceTimersByTimeAsync(STEP_MS);
  expect(check()).toBe(true);
}
async function done<T>(work: Promise<T>): Promise<T> {
  let settled = false;
  work.then(() => (settled = true), () => (settled = true));
  await until(() => settled);
  return work;
}

function open(fake: FakeSp404) {
  const link = new SerialLink(fake.port);
  const states: DeviceState[] = [];
  const session = new Sp404Session(link, (s) => states.push(s));
  const last = () => states.at(-1)!;
  return { link, session, last };
}

const DEVICE = {
  project: 2,
  projectName: "LIVE",
  pads: [
    { pad: 0, name: "KICK", level: 100 },
    { pad: 17, name: "BASS", pan: 40, routing: 2 },
  ],
  bankVolumes: [127, 90, 127, 127, 127, 127, 127, 127, 127, 127],
};

let running: ReturnType<typeof open> | undefined;
beforeEach(() => void vi.useFakeTimers());
afterEach(async () => {
  vi.useRealTimers();
  running?.session.stop();
  await running?.link.close();
});

describe("Sp404Session", () => {
  it("sends only the latest of several queued writes to the same target", async () => {
    const fake = fakeSp404Port(DEVICE);
    running = open(fake);
    await done(running.session.start());
    const before = fake.sent.length;
    for (const level of [10, 20, 30, 40]) running.session.send("level:0", mixChangeFrame({ pad: 0, field: "level", value: level }));
    running.session.send("bank:1", bankVolumeFrame(1, 64));
    await until(() => fake.bankVolume(1) === 64);
    const writes = fake.sent.slice(before).filter((m) => m.command === 0x01);
    expect(writes.map((w) => w.value)).toEqual([10, 40, 63]);
    expect(fake.pad(0)?.level).toBe(40);
  });

  it("renames a pad's sample and the project, showing what the device kept", async () => {
    const fake = fakeSp404Port(DEVICE);
    running = open(fake);
    await done(running.session.start());
    await done(running.session.renamePad(17, "  Sub Bass \u00e9  "));
    expect(fake.pad(17)?.name).toBe("Sub Bass");
    expect(running.last().pads.find((p) => p.pad === 17)?.name).toBe("Sub Bass");
    await done(running.session.renameProject("Night Set"));
    expect(fake.projectName()).toBe("Night Set");
    expect(running.last().projectName).toBe("Night Set");
    const renames = fake.sent.filter((m) => m.name !== undefined);
    expect(renames.map((m) => [m.command, m.target, m.name])).toEqual([[0x02, 17, "Sub Bass"], [0x35, 2, "Night Set"]]);
  });

  it("reloads when the device switches project", async () => {
    const fake = fakeSp404Port(DEVICE);
    running = open(fake);
    await done(running.session.start());
    fake.setProject(4);
    await until(() => running!.last().project === 4 && !running!.last().loading);
  });

  it("doesn't re-read a pad over the app's own edit to it", async () => {
    const fake = fakeSp404Port(DEVICE);
    running = open(fake);
    await done(running.session.start());
    fake.select(1, 1);
    await until(() => running!.last().status?.selectedBank === 1);
    const block = running.last().pads.find((p) => p.pad === 17)!;
    running.session.notePad({ ...block, mix: { ...block.mix, pan: 90 } }); // sent, but the device hasn't caught up
    await vi.advanceTimersByTimeAsync(POLL_MS * (REREAD_EVERY + 2));
    expect(running.last().pads.find((p) => p.pad === 17)?.mix.pan).toBe(90);
  });
});

