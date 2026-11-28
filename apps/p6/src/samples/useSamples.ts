// The sample side (docs/p6-design.md › Samples): banks and pads, the audio they use, sample sets, auditioning, and
// writing banks to the P-6's drive in storage mode.

import { useCallback, useEffect, useState } from "react";
import { newPad, PADS_PER_BANK, padAt, setPad, type Pad, type PadAt } from "../core/pads";
import { emptySet, filesOf, sampleSetFromJson, sampleSetToJson, type SampleSet } from "../core/sampleSet";
import { files, type Drive, type SetFolder } from "../files";
import { decode, play, secondsOf, stop } from "./audio";
import { decodeAll, padFiles, renderAt, uniqueName, useStore } from "./sampleStore";

const SET_DIR_KEY = "p6.setDir";
const DRIVE_POLL_MS = 2000;

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const folderName = (dir: string) => dir.split(/[\\/]/).pop() ?? dir;
const sameAt = (a: PadAt | null, b: PadAt) => a?.bank === b.bank && a.pad === b.pad;

function useDrive() {
  const [drive, setDrive] = useState<Drive | null>(null);
  useEffect(() => {
    const f = files();
    if (!f) return;
    const look = () => void f.findDrive().then(setDrive, () => setDrive(null));
    look();
    const t = setInterval(look, DRIVE_POLL_MS);
    return () => clearInterval(t);
  }, []);
  return drive;
}

type Status = (s: string) => void;
type Store = ReturnType<typeof useStore>;

// Sample set folders: open (and reopen the last one at launch), save, save as, new.
function useSetFolders(set: SampleSet, setSet: (s: SampleSet) => void, store: Store, setStatus: Status) {
  const [setDir, setSetDir] = useState<string | null>(null);
  const remember = useCallback((dir: string | null) => {
    setSetDir(dir);
    if (dir) localStorage.setItem(SET_DIR_KEY, dir);
    else localStorage.removeItem(SET_DIR_KEY);
  }, []);
  const take = useCallback(async (folder: SetFolder) => {
    const next = sampleSetFromJson(folder.json);
    store.replace(await decodeAll(folder.files));
    setSet(next);
    remember(folder.dir);
    setStatus(`Opened ${folderName(folder.dir)}`);
  }, [store, setSet, remember, setStatus]);

  useEffect(() => {
    const dir = localStorage.getItem(SET_DIR_KEY);
    if (dir) files()?.readSet(dir).then(take, () => remember(null));
  }, []); // once, at launch

  const save = async (asNew: boolean) => {
    const f = files();
    if (!f) return setStatus("Saving needs the desktop app");
    const out = filesOf(set).flatMap((name) => {
      const s = store.ref.current.get(name);
      return s ? [{ name, data: s.data }] : [];
    });
    const dir = await f.saveSet(asNew ? null : setDir, sampleSetToJson(set), out);
    if (!dir) return;
    remember(dir);
    setStatus(`Saved ${folderName(dir)}`);
  };
  const fail = (e: unknown) => setStatus(message(e));
  return {
    setDir,
    newSet: () => { store.replace(new Map()); setSet(emptySet()); remember(null); },
    openSet: () => files()?.openSet().then((r) => r && take(r)).catch(fail),
    saveSet: () => save(false).catch(fail),
    saveSetAs: () => save(true).catch(fail),
  };
}

// LOAD: the picked files go onto the selected pad and the ones after it in the bank.
async function loadInto(set: SampleSet, at: PadAt, store: Store, setStatus: Status): Promise<SampleSet> {
  const picked = (await files()?.pickAudio()) ?? [];
  let banks = set.banks;
  let pad = at.pad;
  for (const file of picked.slice(0, PADS_PER_BANK - at.pad)) {
    try {
      const audio = await decode(file.data);
      const name = uniqueName(file.name, store.ref.current);
      store.add(name, { audio, data: file.data });
      const source = { file: name, seconds: secondsOf(audio), channels: audio.channels.length };
      banks = setPad(banks, { bank: at.bank, pad: pad++ }, newPad(source, file.name.replace(/\.[^.]+$/, "")));
    } catch {
      setStatus(`Couldn't read ${file.name}`);
    }
  }
  return { ...set, banks };
}

function useAudition(set: SampleSet, store: Store) {
  const [playing, setPlaying] = useState<PadAt | null>(null);
  const audition = useCallback((at: PadAt) => {
    if (sameAt(playing, at)) return stop();
    const audio = renderAt(set, store.ref.current, at);
    if (!audio) return;
    setPlaying(at);
    void play(audio, () => setPlaying((p) => (sameAt(p, at) ? null : p)));
  }, [set, store, playing]);
  return { playing, audition };
}

export function useSamples() {
  const [set, setSet] = useState<SampleSet>(emptySet);
  const [bank, setBank] = useState(0);
  const [selected, setSelected] = useState(0);
  const [status, setStatus] = useState("");
  const store = useStore();
  const drive = useDrive();
  const folders = useSetFolders(set, setSet, store, setStatus);
  const { playing, audition } = useAudition(set, store);
  const fail = (e: unknown) => setStatus(message(e));

  const writeBanks = async (banks: number[], clearEmpty: boolean) => {
    const r = await files()?.writeBanks({ banks, files: padFiles(set, store.ref.current, banks), clearEmpty }).catch(fail);
    if (r) setStatus(`Wrote ${r.written} pad${r.written === 1 ? "" : "s"} to the P-6. Eject the P-6 drive, press KYBD on the P-6 and wait for “donE”.`);
  };
  const change = (f: (s: SampleSet) => SampleSet) => setSet(f);

  return {
    set, bank, setBank, selected, setSelected, status, drive, playing, audition, writeBanks, ...folders,
    storeVersion: store.version,
    stored: (file: string) => store.ref.current.get(file),
    loadFiles: () => (files() ? loadInto(set, { bank, pad: selected }, store, setStatus).then(setSet, fail) : setStatus("Loading samples needs the desktop app")),
    updatePad: (at: PadAt, c: Partial<Pad>) => change((s) => {
      const pad = padAt(s.banks, at);
      return pad ? { ...s, banks: setPad(s.banks, at, { ...pad, ...c }) } : s;
    }),
    eject: (at: PadAt) => change((s) => ({ ...s, banks: setPad(s.banks, at, null) })),
    toggleForceMono: (b: number) => change((s) => ({ ...s, forceMono: s.forceMono.map((v, i) => (i === b ? !v : v)) })),
    clearBank: (b: number) => change((s) => ({ ...s, banks: s.banks.map((x, i) => (i === b ? x.map(() => null) : x)) })),
  };
}

export type Samples = ReturnType<typeof useSamples>;
