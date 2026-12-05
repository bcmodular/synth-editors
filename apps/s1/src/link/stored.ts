// A setting kept in localStorage, as a string.
import { useCallback, useState } from "react";

export function useStored(key: string, initial: string): [string, (v: string) => void] {
  const [value, setValue] = useState(() => localStorage.getItem(key) ?? initial);
  const set = useCallback((v: string) => {
    localStorage.setItem(key, v);
    setValue(v);
  }, [key]);
  return [value, set];
}
