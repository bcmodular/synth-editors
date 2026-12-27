// A library folder: the remembered root folder and its tree, refreshed whenever files change (in the app or in
// Finder). The app says where the files come from (its preload's file calls), under which key the folder is
// remembered, and how a listing becomes its entries (`parse`, which must not change between renders).
import { useCallback, useEffect, useState } from "react";

// What the app's preload offers for the library's files (window.tb3Files, window.jvFiles).
export interface LibraryFiles<N = unknown> {
  choose(): Promise<string | null>; // folder picker; opens and returns the new root
  open(dir: string): Promise<string>;
  list(): Promise<N[]>;
  rename(from: string, to: string): Promise<void>;
  trash(path: string): Promise<void>;
  mkdir(path: string): Promise<void>;
  rmdir(path: string): Promise<void>; // fails unless the folder is empty
  reveal(path: string): Promise<void>;
  onChanged(cb: () => void): () => void;
}

export interface LibraryFolder<E> {
  available: boolean; // false in a browser: the library needs the desktop app
  root: string | null;
  tree: E[];
  error: string | null;
  choose: () => Promise<void>;
  refresh: () => Promise<void>;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

function saved(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function useLibraryFolder<N, E>(files: LibraryFiles<N> | undefined, rootKey: string, parse: (nodes: N[]) => E[]): LibraryFolder<E> {
  const [root, setRoot] = useState<string | null>(null);
  const [tree, setTree] = useState<E[]>([]);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!files) return;
    try {
      setTree(parse(await files.list()));
      setError(null);
    } catch (e) {
      setError(message(e));
    }
  }, [files, parse]);

  const opened = useCallback(
    (dir: string) => {
      setRoot(dir);
      try {
        localStorage.setItem(rootKey, dir);
      } catch {
        // Remembering the folder is a convenience.
      }
      void refresh();
    },
    [refresh, rootKey],
  );

  useEffect(() => {
    if (!files) return;
    const dir = saved(rootKey);
    if (dir) files.open(dir).then(opened, (e: unknown) => setError(message(e)));
    return files.onChanged(() => void refresh());
  }, [files, opened, refresh, rootKey]);

  const choose = useCallback(async () => {
    const dir = await files?.choose();
    if (dir) opened(dir);
  }, [files, opened]);

  return { available: Boolean(files), root, tree, error, choose, refresh };
}
