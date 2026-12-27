// The mixer with its edits in the undo history (useHistory.ts): before each one the desk is noted, and undoing sends
// the device back to it. Renames aren't steps (the SP-404 keeps names itself).

import { useCallback, useEffect, useRef } from "react";
import type { MixField, MixerPad, MixScene, SafeType } from "../core/mixer";
import { BANK_LETTERS, padLabel } from "../mixer/banks";
import type { DeskSnapshot } from "../mixer/deskSnapshot";
import type { Mixer } from "../mixer/useMixer";
import type { EditorHistory, UndoStep } from "./useHistory";

const FIELD_NAME: Record<MixField, string> = {
  level: "Level", pan: "Pan", routing: "Routing", muteGroup: "Mute group", attack: "Attack", hold: "Hold", release: "Release",
};

export function useUndoableMixer(mixer: Mixer, history: EditorHistory, project: number | undefined): Mixer {
  const latest = useRef(mixer);
  latest.current = mixer;
  const { rememberAction, forgetMixer } = history;
  useEffect(() => forgetMixer(), [forgetMixer, project]);

  // Note the desk, then make the edit. Redo goes to the desk as it was when the step was undone.
  const step = useCallback((what: UndoStep, edit: (m: Mixer) => void) => {
    const before = latest.current.snapshot();
    let after: DeskSnapshot | undefined;
    rememberAction(what, {
      undo: async () => {
        after = latest.current.snapshot();
        latest.current.restore(before);
      },
      redo: async () => {
        if (after) latest.current.restore(after);
      },
    });
    edit(latest.current);
  }, [rememberAction]);

  const setValue = useCallback((pad: number, field: MixField, value: number) =>
    step({ label: `${FIELD_NAME[field]} ${padLabel(pad)}`, mergeKey: `pad:${pad}:${field}` }, (m) => m.setValue(pad, field, value)),
  [step]);
  const setValues = useCallback((pad: number, values: Partial<MixerPad["mix"]>) =>
    step({ label: `Envelope ${padLabel(pad)}` }, (m) => m.setValues(pad, values)), [step]);
  const mute = useCallback((pad: number) => step({ label: `MUTE ${padLabel(pad)}` }, (m) => m.mute(pad)), [step]);
  const solo = useCallback((pad: number) => step({ label: `SOLO ${padLabel(pad)}` }, (m) => m.solo(pad)), [step]);
  const recall = useCallback((scene: MixScene, safe: ReadonlySet<SafeType>) =>
    step({ label: "Recall mix scene" }, (m) => m.recall(scene, safe)), [step]);
  const setBankVolume = useCallback((bank: number, volume: number) =>
    step({ label: `Bank ${BANK_LETTERS[bank]} volume`, mergeKey: `bank:${bank}` }, (m) => m.setBankVolume(bank, volume)), [step]);
  const muteBank = useCallback((bank: number) =>
    step({ label: `MUTE bank ${BANK_LETTERS[bank]}` }, (m) => m.muteBank(bank)), [step]);
  const soloBank = useCallback((bank: number) =>
    step({ label: `SOLO bank ${BANK_LETTERS[bank]}` }, (m) => m.soloBank(bank)), [step]);

  return { ...mixer, setValue, setValues, mute, solo, recall, setBankVolume, muteBank, soloBank };
}
