// Choosing one of the JV's patches by bank select and program change, sent on the patch channel the JV says it takes
// them on (read with SysEx, which reaches it whatever its channel; the editor's channel setting follows it), then
// checked: the JV must then say it holds that patch. Resolves to null once it does, or to what went wrong.

import { patchLabel, programChange, type Bank } from "../core/banks";
import { holdsPatch } from "../core/system";
import { readSystem } from "./readSystem";
import type { JvLink } from "./useJvLink";

type ChooseLink = Pick<JvLink, "send" | "subscribe" | "device" | "channel" | "setChannel">;

type ProgramChannel = { channel: number } | { problem: string };

async function programChannel(link: ChooseLink): Promise<ProgramChannel> {
  const s = await readSystem(link);
  if (!s) return { problem: "No reply from the JV. Check the ports and the MIDI ▾ settings." };
  if (!s.takesPrograms) {
    return { problem: "The JV ignores program changes: turn on Rx Program Change and Rx Bank Select (SYSTEM › MIDI)." };
  }
  if (s.patchChannel !== link.channel) link.setChannel(s.patchChannel);
  return { channel: s.patchChannel };
}

export async function choosePatch(link: ChooseLink, bank: Bank, number: number): Promise<string | null> {
  const ch = await programChannel(link);
  if ("problem" in ch) return ch.problem;
  programChange(bank, number, ch.channel).forEach((m, i) => link.send(m, ["bank MSB", "bank LSB", "program"][i]!));
  const now = await readSystem(link); // the JV handles MIDI in order: this answers after the program change
  return now && holdsPatch(now, bank, number) ? null : `The JV didn't change to ${patchLabel(bank, number)}.`;
}
