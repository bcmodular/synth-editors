// The file access the Electron main process offers (electron/main.cjs, exposed by preload.cjs). Absent when the page
// runs in a plain browser, where the sample side says so and the granular side still works.

export interface NamedFile {
  name: string;
  data: Uint8Array;
}

export interface SetFolder {
  dir: string;
  json: string;
  files: NamedFile[];
}

export interface Drive {
  root: string;
  importDir: string;
  name: string;
}

export interface PadFile extends NamedFile {
  bank: number; // 0–7, A–H
  pad: number; // 0–5
}

export interface WriteJob {
  banks: number[];
  files: PadFile[];
  clearEmpty: boolean; // also empty the folders of pads with nothing in the app
}

export interface P6Files {
  pickAudio(): Promise<NamedFile[]>;
  openSet(): Promise<SetFolder | null>;
  readSet(dir: string): Promise<SetFolder>;
  saveSet(dir: string | null, json: string, files: NamedFile[]): Promise<string | null>;
  openJson(): Promise<{ path: string; text: string } | null>;
  saveJson(file: string | null, defaultName: string, text: string): Promise<string | null>;
  findDrive(): Promise<Drive | null>;
  writeBanks(job: WriteJob): Promise<{ written: number; drive: string }>;
}

export const files = (): P6Files | undefined => (window as unknown as { p6Files?: P6Files }).p6Files;
