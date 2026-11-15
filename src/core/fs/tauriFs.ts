import { invoke } from '@tauri-apps/api/core';
import { open, save } from '@tauri-apps/plugin-dialog';
import { exists, readDir, readTextFile, stat, writeTextFile } from '@tauri-apps/plugin-fs';
import { joinPath } from './paths';
import type { FileSystem } from './types';

const MARKDOWN_FILTER = [{ name: 'Markdown', extensions: ['md', 'markdown'] }];

export const tauriFs: FileSystem = {
  async pickFolder() {
    // recursive: the dialog plugin adds the picked folder *and its subfolders*
    // to the fs scope, so the app can read only what the user chose.
    const picked = await open({ directory: true, recursive: true, multiple: false, title: '폴더 열기' });
    return typeof picked === 'string' ? picked : null;
  },

  // The dialog plugin also adds a picked file / save path to the fs scope.
  async pickFile() {
    const picked = await open({ multiple: false, directory: false, title: '파일 열기', filters: MARKDOWN_FILTER });
    return typeof picked === 'string' ? picked : null;
  },

  async pickSavePath(defaultName, defaultDir) {
    const picked = await save({
      title: '다른 이름으로 저장',
      defaultPath: defaultDir ? joinPath(defaultDir, defaultName) : defaultName,
      filters: MARKDOWN_FILTER,
    });
    return picked ?? null;
  },

  async readDir(path) {
    const entries = await readDir(path);
    return entries.map((e) => ({ name: e.name, path: joinPath(path, e.name), isDirectory: e.isDirectory }));
  },

  readTextFile(path) {
    return readTextFile(path);
  },

  writeTextFile(path, content) {
    return writeTextFile(path, content);
  },

  exists(path) {
    return exists(path);
  },

  async isDirectory(path) {
    return (await stat(path)).isDirectory;
  },

  // Rust commands (src-tauri/src/lib.rs).
  async readImage(path) {
    return new Uint8Array(await invoke<ArrayBuffer>('read_image', { path }));
  },

  parentFolder(path) {
    return invoke<string | null>('allow_parent_folder', { path });
  },
};
