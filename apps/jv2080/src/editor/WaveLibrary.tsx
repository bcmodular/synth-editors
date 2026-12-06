// The wave library: a panel over the editor for one tone (ui/PickerPanel.tsx), with search, the instrument categories
// (core/waveCategories.ts) and the waves as a grid. A click sets the wave on the JV straight away, so you hear it, and
// leaves the panel open to try others; a double-click picks and closes.

import { useMemo, useState } from "react";
import { findWaves, WAVE_CATEGORIES, type WaveEntry } from "../core/waveCategories";
import type { WaveGroup } from "../core/waves";
import { FilterList, PickerPanel } from "../ui/PickerPanel";

export interface WaveLibraryProps {
  title: string;
  colour: string;
  current: { group: WaveGroup | undefined; number: number };
  onPick: (wave: WaveEntry) => void;
  onClose: () => void;
}

const ALL = "All";
const only = (c: string) => (c === ALL ? undefined : c);

export function WaveLibrary({ title, colour, current, onPick, onClose }: WaveLibraryProps) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(ALL);
  const waves = useMemo(() => findWaves(query, only(category)), [query, category]);
  const filters = [ALL, ...WAVE_CATEGORIES].map((name) => ({ name, count: findWaves(query, only(name)).length }));
  const describe = (w: WaveEntry) => ({
    key: `${w.group}-${w.number}`,
    name: w.name.replace(/^REV /, ""),
    current: w.group === current.group && w.number === current.number,
    tags: (
      <>
        {w.reversed && <i>REV</i>}
        <i>{w.group} {String(w.number + 1).padStart(3, "0")}</i>
      </>
    ),
  });
  return (
    <PickerPanel title={title} colour={colour} search={{ query, onQuery: setQuery, placeholder: "Search waves" }}
      count={`${waves.length} waves`} filters={<FilterList filters={filters} on={category} onChoose={setCategory} />}
      items={waves} describe={describe} onPick={onPick} onClose={onClose} />
  );
}
