import { ask } from '@tauri-apps/plugin-dialog';
import { openUrl } from '@tauri-apps/plugin-opener';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { isDesktop } from '../core/fs';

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
