// Which variant each device with variants was last on (the JV-2080's channel, the SP-404's mode), so pressing its
// key goes back there (core/deckLayout.ts › startOf). With two decks, ▼ ▲ on a device the keys don't play set it
// too (pick), for Keys → here. Kept in local storage, so it outlasts a restart.

import { useCallback, useEffect, useState } from "react";
import { activeDevice, variantIndex, type DeckDevice, type DeckState } from "../core/deckLayout";

const KEY = "h12.lastVariant";

type Last = Readonly<Record<string, string>>;

function saved(): Last {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return v && typeof v === "object" ? (v as Last) : {};
  } catch {
    return {};
  }
}

function save(last: Last) {
  try {
    localStorage.setItem(KEY, JSON.stringify(last));
  } catch {
    // only a convenience
  }
}

// The variant the device plays now, if it's a device with variants: [device, variant].
function playing(slots: readonly DeckDevice[], s: DeckState): [string, string] | undefined {
  const d = activeDevice(slots, s);
  const v = d && d.variants.length > 1 ? d.variants[variantIndex(d, s)] : undefined;
  return d && v ? [d.label, v.label] : undefined;
}

export function useLastVariants(slots: readonly DeckDevice[], s: DeckState) {
  const [last, setLast] = useState<Last>(saved);
  const pick = useCallback((device: string, variant: string) => setLast((l) => {
    if (l[device] === variant) return l;
    const next = { ...l, [device]: variant };
    save(next);
    return next;
  }), []);
  const [device, variant] = playing(slots, s) ?? [];
  useEffect(() => {
    if (device && variant) pick(device, variant);
  }, [device, variant, pick]);
  return { last, pick };
}
