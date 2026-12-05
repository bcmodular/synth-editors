/// <reference types="vite/client" />

// Exposed by electron/preload.cjs; absent when the renderer runs in a plain browser.
interface BackupFolder {
  path: string; // relative to the library root, "/"-separated
  name: string; // the folder's own name
  files: string[]; // its pattern files, upper case, sorted
  modified: number; // ms since the epoch
}

interface DriveState {
  path: string; // where the S-1's drive is mounted
  patterns: number; // pattern files in its BACKUP folder
}

interface Window {
  s1Files?: {
    choose(): Promise<string | null>; // folder picker; opens and returns the new root
    open(dir: string): Promise<string>;
    backups(): Promise<BackupFolder[]>;
    readBackup(path: string): Promise<Record<string, string>>; // file name → text
    reveal(path: string): Promise<void>;
    onChanged(cb: () => void): () => void;
    driveState(): Promise<DriveState | null>;
    importBackup(): Promise<string>; // the new backup's folder
    eject(): Promise<void>;
    onDrive(cb: (d: DriveState | null) => void): () => void;
  };
}
