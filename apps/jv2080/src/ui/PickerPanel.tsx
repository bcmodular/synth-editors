// A library panel over the editor (the wave library, the patch library): a title, a search, filters on the left with
// their counts, and the items as a grid. A click picks an item and leaves the panel open to try others; a double-click
// picks and closes. Escape or a press outside closes it. The panel's colour is --acc.

import { useEffect, useRef, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useDismiss } from "@synth-editors/ui";

export interface Filter {
  name: string;
  count: number;
}

export function FilterList(p: { filters: readonly Filter[]; on: string; onChoose: (name: string) => void }) {
  return (
    <div className="wl-cats">
      {p.filters.map((f) => (
        <button key={f.name} className={`wl-cat ${f.name === p.on ? "on" : ""}`} disabled={f.count === 0}
          onClick={() => p.onChoose(f.name)}>
          <span>{f.name}</span>
          <em>{f.count}</em>
        </button>
      ))}
    </div>
  );
}

export interface PickerItem {
  key: string;
  name: string;
  tags: ReactNode;
  current: boolean;
}

export interface PickerPanelProps<T> {
  title: string;
  colour: string;
  className?: string;
  search: { query: string; onQuery: (q: string) => void; placeholder: string };
  count: string; // eg. "128 waves"
  head?: ReactNode; // more filters beside the search
  filters: ReactNode; // the column on the left (a FilterList)
  items: readonly T[];
  describe: (item: T) => PickerItem;
  onPick: (item: T) => void;
  onClose: () => void;
  onMenu?: (item: T, e: MouseEvent) => void; // a right-click on an item
  staysOpen?: boolean; // a double-click picks without closing (a pick that asks first)
}

// Dialogs and menus opened from the panel: a press in one doesn't close it.
const OPENED_FROM_HERE = ".dialog-back, .ctxmenu";

export function PickerPanel<T>(p: PickerPanelProps<T>) {
  const panel = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  useDismiss(panel, p.onClose, OPENED_FROM_HERE);
  useEffect(() => search.current?.focus(), []);
  const host = document.querySelector<HTMLElement>(".editor") ?? document.body;
  return createPortal(
    <div className={`wavelib ${p.className ?? ""}`} ref={panel} role="dialog" aria-label={p.title}
      style={{ ["--acc" as string]: p.colour }}>
      <div className="wl-head">
        <span className="wl-title">{p.title}</span>
        <input ref={search} className="pick wl-search" placeholder={p.search.placeholder} value={p.search.query}
          aria-label={p.search.placeholder} onChange={(e) => p.search.onQuery(e.target.value)} />
        {p.head}
        <span className="wl-count">{p.count}</span>
      </div>
      <div className="wl-body">
        {p.filters}
        <div className="wl-grid">
          {p.items.map((item) => {
            const d = p.describe(item);
            return (
              <button key={d.key} className={`wl-wave ${d.current ? "on" : ""}`}
                onClick={() => p.onPick(item)} onDoubleClick={p.staysOpen ? undefined : () => { p.onPick(item); p.onClose(); }}
                onContextMenu={p.onMenu && ((e) => { e.preventDefault(); p.onMenu?.(item, e); })}>
                <span className="wl-name">{d.name}</span>
                <span className="wl-tags">{d.tags}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>,
    host,
  );
}
