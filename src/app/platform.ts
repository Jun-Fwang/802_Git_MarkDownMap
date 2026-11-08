import { ask } from '@tauri-apps/plugin-dialog';
import { openUrl } from '@tauri-apps/plugin-opener';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { isDesktop } from '../core/fs';

export type FileDropEvent = { type: 'enter' } | { type: 'leave' } | { type: 'drop'; paths: string[] };

/**
 * Files/folders dragged in from Windows Explorer (desktop app only). Tauri adds
 * dropped paths to the file-system scope itself, so they can be read right away.
 * Returns a cleanup function.
 */
export function listenFileDrop(handler: (event: FileDropEvent) => void): () => void {
  if (!isDesktop) return () => {};
  const unlisten = getCurrentWebview().onDragDropEvent(({ payload }) => {
    if (payload.type === 'enter') handler({ type: 'enter' });
    else if (payload.type === 'leave') handler({ type: 'leave' });
    else if (payload.type === 'drop') handler({ type: 'drop', paths: payload.paths });
  });
  return () => void unlisten.then((fn) => fn());
}

/** Opens an http(s) link in the system browser instead of inside the app window. */
export async function openExternal(url: string) {
  if (isDesktop) await openUrl(url);
  else window.open(url, '_blank', 'noopener,noreferrer');
}

/** Asks whether unsaved changes may be thrown away. */
export async function confirmDiscard(fileName: string): Promise<boolean> {
  const message = `'${fileName}'의 변경 내용을 저장하지 않았습니다.\n저장하지 않고 계속할까요?`;
  if (!isDesktop) return window.confirm(message);
  return ask(message, { title: 'MarkDownMap', kind: 'warning', okLabel: '저장하지 않음', cancelLabel: '취소' });
}

export function setWindowTitle(title: string) {
  document.title = title;
  if (isDesktop) void getCurrentWindow().setTitle(title);
}

/**
 * Asks before the window closes while `isDirty()` is true.
 * Returns a cleanup function.
 */
export function guardWindowClose(isDirty: () => boolean, fileName: () => string): () => void {
  if (!isDesktop) {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirty()) e.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }
  const unlisten = getCurrentWindow().onCloseRequested(async (event) => {
    if (isDirty() && !(await confirmDiscard(fileName()))) event.preventDefault();
  });
  return () => void unlisten.then((fn) => fn());
}
