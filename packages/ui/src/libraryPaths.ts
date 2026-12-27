// Paths inside the library: relative to its root, "/"-separated, "" for the root itself.

export const parentOf = (path: string): string => path.split("/").slice(0, -1).join("/");
export const joinPath = (dir: string, name: string): string => (dir ? `${dir}/${name}` : name);

// "Bass/Acid 1.syx" → "Acid 1"
export const fileStem = (path: string): string => (path.split("/").pop() ?? path).replace(/\.[^.]*$/, "");
