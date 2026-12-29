// The synth chosen on the left deck, or DAW (the right deck shows its keys), kept in local storage so it outlasts a restart:
// otherwise, with the keys on DAW, the right deck starts blank until a synth is chosen again.

import { useCallback, useState } from "react";

const KEY = "h12.chosen";

function saved(): string | undefined {
  try {
    return localStorage.getItem(KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

export function useChosen() {
  const [chosen, setChosen] = useState(saved);
  const choose = useCallback((device: string) => {
    setChosen(device);
    try {
      localStorage.setItem(KEY, device);
    } catch {
      // only a convenience
    }
  }, []);
  return [chosen, choose] as const;
}
