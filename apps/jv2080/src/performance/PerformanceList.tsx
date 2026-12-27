// The Performance tab's place in the sidebar: the performance's file (and whether it has unsaved changes), NEW, SAVE
// and SAVE AS…, and the library's performance files to open one.

import { useMemo } from "react";
import { nameFromPath } from "../core/patchSet";
import { Section } from "../ui/controls";
import { walk } from "@synth-editors/ui";
import type { Library } from "../editor/useLibrary";
import type { Performances } from "./usePerformances";
import type { PerformanceFiles } from "./usePerformanceFiles";

function FileLine({ performances: s, files }: { performances: Performances; files: PerformanceFiles }) {
  return (
    <>
      <div className="setline">
        <span className="lbl">FILE</span>
        <span className="v" title={s.path ?? undefined}>
          {s.path ? nameFromPath(s.path) : "Unsaved performance"}
          {s.dirty ? " ●" : ""}
        </span>
      </div>
      <div className="setbtns">
        <button className="btn mini" onClick={files.startNew}>NEW</button>
        <button className="btn mini" disabled={!s.dirty} onClick={files.save}>SAVE</button>
        <button className="btn mini" onClick={files.saveAs}>SAVE AS…</button>
      </div>
    </>
  );
}

export function PerformanceList(p: { performances: Performances; files: PerformanceFiles; library: Library }) {
  const listed = useMemo(() => Array.from(walk(p.library.tree)).filter((e) => e.kind === "performance"), [p.library.tree]);
  return (
    <Section title="PERFORMANCE" className="pflist">
      <FileLine performances={p.performances} files={p.files} />
      <div className="pf-files" role="list" aria-label="Performance files">
        {listed.map((e) => (
          <button key={e.path} role="listitem" className={`pf-file ${e.path === p.performances.path ? "on" : ""}`}
            title={e.path} onClick={() => p.files.open(e.path)}>
            {nameFromPath(e.name)}
          </button>
        ))}
        {!listed.length && <p className="status">{p.library.root ? "No performances saved yet." : "Choose a library folder to save performances."}</p>}
      </div>
    </Section>
  );
}
