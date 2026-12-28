// The app: the library sidebar (PATCH, SET and the library, shown or hidden from the top strip), then the patch editor:
// top strip, common row and the four tone columns. The whole of it is zoomed to fit the window. A controller's learned
// CCs drive the editor's controls (CC ▾ in the top strip).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { JvLink } from "../link/useJvLink";
import { readPatch } from "../link/readPatch";
import { bufferToPatch, emptyPatch, type Patch } from "../core/patch";
import { DialogHost } from "@synth-editors/ui";
import { CcSettings, LearnBar } from "./CcSettings";
import { CommonRow } from "./CommonRow";
import { isDemo } from "./demoPatch";
import { EditorContext } from "./EditorContext";
import { LibraryBrowser } from "./LibraryBrowser";
import { PatchBlock, SetBlock } from "./PatchesBlock";
import { ToneColumn } from "./ToneColumn";
import { PART_NUMBERS, setPart } from "../core/performance";
import { fileSound } from "../performance/partSounds";
import { PerformanceList } from "../performance/PerformanceList";
import { PerformanceTab } from "../performance/PerformanceTab";
import { usePerformanceFiles } from "../performance/usePerformanceFiles";
import { usePerformances, type Performances } from "../performance/usePerformances";
import { usePatchKnowledge } from "./PatchBrowser";
import { TopStrip, type Tab } from "./TopStrip";
import { useCcLearn } from "./useCcLearn";
import { useController } from "./useController";
import { useFitZoom } from "@synth-editors/ui";
import { useJvSession, type JvSession } from "./useJvSession";
import { useLearnPick } from "./useLearnPick";
import { walk } from "@synth-editors/ui";
import { useLibrary, type LibEntry, type Library } from "./useLibrary";
import { useSetActions } from "./useSetActions";
import { useWriteNew } from "./useWriteNew";
import { useUndoKeys } from "@synth-editors/ui";

// What shows before there's a patch to edit.
function waitingMessage(portsReady: boolean, readFailed: boolean): string {
  if (readFailed) return "No reply from the JV. Check the ports and the MIDI ▾ settings, then SYNC FROM JV.";
  return portsReady ? "Reading the patch from the JV…" : "Choose the JV's MIDI ports, then SYNC FROM JV.";
}

const portsReady = (link: JvLink) => link.outName !== "" && link.inName !== "" && link.outputs.length > 0;

// Once the ports are known (never in demo mode): a patch kept from the last session goes to the JV, so the JV plays
// what the editor shows; otherwise the JV's patch is read in. Returns whether the ports are known.
function useFirstContact(link: JvLink, demo: boolean, session: JvSession): boolean {
  const ready = portsReady(link);
  const shouldContact = ready && !demo;
  const done = useRef(false);
  const { activePatch, syncFromJv, syncToJv } = session;
  useEffect(() => {
    if (!shouldContact || done.current) return;
    done.current = true;
    void (activePatch ? syncToJv() : syncFromJv());
  }, [shouldContact, activePatch, syncFromJv, syncToJv]);
  return ready;
}

// Esc backs out of a slot mode (DELETE, GRAB).
function useEscape(session: JvSession) {
  const { mode, setMode } = session;
  useEffect(() => {
    if (!mode) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMode(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, setMode]);
}

// A message for a few seconds: an error (a file that wouldn't save or open, an undo step that failed) or a notice
// that something was done (a patch written to the JV).
function useToast() {
  const [toast, setToast] = useState<{ text: string; good: boolean } | null>(null);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);
  const setError = useCallback((text: string | null) => setToast(text ? { text, good: false } : null), []);
  const setNotice = useCallback((text: string) => setToast({ text, good: true }), []);
  return { toast, setError, setNotice };
}

const SIDE_KEY = "jv2080.sidebar";

function useSidebar() {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(SIDE_KEY) !== "closed";
    } catch {
      return true;
    }
  });
  const toggle = useCallback(() => setOpen((o) => {
    try {
      localStorage.setItem(SIDE_KEY, o ? "closed" : "open");
    } catch {
      // Remembering it is a convenience.
    }
    return !o;
  }), []);
  return { open, toggle };
}

// Every folder in the library, "" for the library folder itself.
const foldersOf = (library: Library) =>
  ["", ...Array.from(walk(library.tree), (e) => (e.kind === "dir" ? e.path : null)).filter((f): f is string => f !== null)];

interface SidebarProps {
  session: JvSession;
  library: Library;
  onError: (msg: string) => void;
  tab: Tab;
  onTab: (tab: Tab) => void;
  performances: Performances;
  onPatchForPart: (e: LibEntry) => void; // a library patch chosen on the Performance tab
}

function Sidebar(p: SidebarProps) {
  const { session, library } = p;
  const [folder, setFolder] = useState("");
  const folders = useMemo(() => foldersOf(library), [library]);
  const actions = useSetActions(session, folder, folders, p.onError);
  const files = usePerformanceFiles(p.performances, useWriteNew(folder, folders), p.onError);
  const findPatch = (path: string) => {
    for (const e of walk(library.tree)) if (e.path === path) return e.patch;
    return undefined;
  };
  const performing = p.tab === "performance";
  const openPerformance = (path: string) => {
    p.onTab("performance");
    files.open(path);
  };
  return (
    <aside className="side">
      {performing ? (
        <PerformanceList performances={p.performances} files={files} library={library} />
      ) : (
        <>
          <PatchBlock session={session} actions={actions} hasLibrary={Boolean(library.root)} />
          <SetBlock session={session} actions={actions} findPatch={findPatch} />
        </>
      )}
      <LibraryBrowser library={library} session={session} actions={actions} folder={folder} onFolder={setFolder}
        onError={p.onError} onOpenPerformance={openPerformance} onPatch={performing ? p.onPatchForPart : undefined} />
    </aside>
  );
}

const RHYTHM_PART = 10; // part 10 plays a rhythm set, which isn't a patch

async function readPartPatch(link: JvLink, number: number): Promise<Patch | undefined> {
  const buffer = emptyPatch();
  return (await readPatch(link, buffer, () => {}, [0x02, number - 1, 0x00, 0x00])) ? bufferToPatch(buffer) : undefined;
}

// Opens a part's patch in the editor: the copy we hold, or for a JV patch the one the JV's part is playing, read from
// the part's own temporary patch (not part 10: a rhythm set isn't a patch).
function useOpenPart(link: JvLink, session: JvSession, performances: Performances, onError: (m: string) => void) {
  const { load, guard, offline } = session;
  const { perf } = performances;
  const latest = useRef(0); // the newest selection: a slower read for an earlier one is dropped
  const readFromJv = useCallback(async (number: number, name: string, asked: number) => {
    const patch = await guard(() => readPartPatch(link, number));
    if (asked !== latest.current) return;
    if (patch) load(patch, name);
    else onError(`Couldn't read part ${number}'s patch from the JV.`);
  }, [link, guard, load, onError]);
  return useCallback((i: number) => {
    const asked = ++latest.current;
    const sound = perf.parts[i]?.sound;
    const number = PART_NUMBERS[i]!;
    if (sound?.kind === "patch") load(sound.patch, sound.name);
    else if (sound && number !== RHYTHM_PART && !offline) void readFromJv(number, sound.name, asked);
  }, [perf, load, offline, readFromJv]);
}

// The part a library patch goes to; selecting a part also opens its patch in the Patch tab.
function usePartSelection(link: JvLink, session: JvSession, performances: Performances, onError: (m: string) => void) {
  const [selected, setSelected] = useState<number | null>(null);
  const { update } = performances;
  const openPart = useOpenPart(link, session, performances, onError);
  const selectPart = useCallback((i: number) => {
    setSelected(i);
    openPart(i);
  }, [openPart]);
  const patchForPart = useCallback((e: LibEntry) => {
    if (selected === null) return onError("Click a part's name on the desk first, then choose its patch.");
    if (e.patch) update((cur) => setPart(cur, selected, { sound: fileSound(e.path, e.patch!) }), `part ${PART_NUMBERS[selected]}'s patch`);
  }, [selected, update, onError]);
  return { selected, selectPart, patchForPart };
}

// Shown when the JV isn't in the tab's mode (changed on its panel, or found so at the start), with the way back.
function ModeStrip({ performances: { wrongMode, matchMode }, tab }: { performances: Performances; tab: Tab }) {
  if (!wrongMode) return null;
  const wanted = tab === "performance" ? "PERFORMANCE" : "PATCH";
  return (
    <div className="mode-strip" role="status">
      <span>The JV is in {wrongMode} mode{tab === "performance" ? ": edits here aren't sent to it" : ""}.</span>
      <button className="btn" onClick={matchMode}>SWITCH TO {wanted} MODE</button>
    </div>
  );
}

function EditorApp({ link }: { link: JvLink }) {
  const [demo] = useState(isDemo);
  const { toast, setError, setNotice } = useToast();
  const tell = useMemo(() => ({ onError: setError, onNotice: setNotice }), [setError, setNotice]);
  const session = useJvSession(link, { demo, onError: setError });
  const { patch, setValue, sendParam, resync: reread } = session;
  const ready = useFirstContact(link, demo, session);
  useEscape(session);
  const library = useLibrary();
  const side = useSidebar();
  const learn = useCcLearn();
  useController(link, learn, session.patchNow, setValue);
  useLearnPick(learn);

  const [root, setRoot] = useState<HTMLElement | null>(null);
  useFitZoom(root);

  const knowledge = usePatchKnowledge(link, session);
  const [tab, setTab] = useState<Tab>("patch");
  const { syncToJv, guard } = session;
  const backToPatch = useCallback(() => void syncToJv(), [syncToJv]);
  const performances = usePerformances({
    link, offline: demo, connected: ready, showing: tab === "performance" && ready, guard, onError: setError, onLeave: backToPatch,
  });
  const findLibraryPatch = useCallback((path: string) => {
    for (const e of walk(library.tree)) if (e.path === path) return e.patch;
    return undefined;
  }, [library.tree]);
  const steps = tab === "performance" ? performances : session; // what UNDO, REDO and their keys act on
  useUndoKeys(steps);
  const { selected, selectPart, patchForPart } = usePartSelection(link, session, performances, setError);
  const openSet = useMemo(() => ({ path: session.state.setPath, slots: session.state.slots }),
    [session.state.setPath, session.state.slots]);

  const resync = useCallback(() => void (demo || reread()), [demo, reread]);
  const api = useMemo(() => (patch ? { patch, setValue, sendParam, resync } : null), [patch, setValue, sendParam, resync]);
  return (
    <EditorContext.Provider value={api}>
      <main className={`app ${session.previewKey ? "auditioning" : ""} ${learn.learning === "pick" ? "learning" : ""}`}
        ref={setRoot}>
        {side.open && <Sidebar session={session} library={library} onError={setError} tab={tab} onTab={setTab}
          performances={performances} onPatchForPart={patchForPart} />}
        <div className="editor">
          <TopStrip link={link} session={session} sideOpen={side.open} onToggleSide={side.toggle} tell={tell}
            knowledge={knowledge} tab={tab} onTab={setTab} steps={steps} cc={<CcSettings link={link} learn={learn} />} />
          <ModeStrip performances={performances} tab={tab} />
          {tab === "performance" ? (
            <PerformanceTab link={link} performances={performances} known={knowledge.known} onError={setError}
              editorPatch={session.patchNow} findLibraryPatch={findLibraryPatch} libraryTree={library.tree}
              openSet={openSet} selected={selected} onSelect={selectPart} />
          ) : api ? (
            <>
              <CommonRow />
              <div className="tones">
                {[0, 1, 2, 3].map((t) => <ToneColumn key={t} tone={t} />)}
              </div>
            </>
          ) : (
            <p className="empty">{waitingMessage(ready, session.readFailed)}</p>
          )}
        </div>
      </main>
      <LearnBar learn={learn} />
      {toast && <div className={`toast ${toast.good ? "good" : ""}`} onClick={() => setError(null)}>{toast.text}</div>}
    </EditorContext.Provider>
  );
}

export function Editor({ link }: { link: JvLink }) {
  return (
    <DialogHost>
      <EditorApp link={link} />
    </DialogHost>
  );
}
