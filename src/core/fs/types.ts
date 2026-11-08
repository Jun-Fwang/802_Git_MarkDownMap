/** One entry of a folder listing. `path` is absolute and usable with the same FileSystem. */
export interface FsEntry {
  name: string;
  path: string;
  isDirectory: boolean;
}

/**
 * The only way the UI touches the disk. The desktop app uses the Tauri
 * implementation; the browser dev build uses an in-memory demo folder.
 */
export interface FileSystem {
  /** Asks the user to pick a folder. Resolves to null when cancelled. */
  pickFolder(): Promise<string | null>;
  /** Direct children of a folder (unsorted, unfiltered). */
  readDir(path: string): Promise<FsEntry[]>;
  readTextFile(path: string): Promise<string>;
  writeTextFile(path: string, content: string): Promise<void>;
  /** True for a folder, false for a file (throws if the path does not exist or is not allowed). */
  isDirectory(path: string): Promise<boolean>;
}
