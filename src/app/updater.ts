import { invoke } from '@tauri-apps/api/core';
import { ask, message } from '@tauri-apps/plugin-dialog';
import { check } from '@tauri-apps/plugin-updater';
import { isDesktop } from '../core/fs';

/**
 * Auto update (desktop app only): a few seconds after start, asks GitHub Releases
 * whether a newer version exists. If the user agrees it is downloaded in the
 * background, and installed (the app restarts) once unsaved changes are dealt with.
 * Offline or any other failure is silent: the app just keeps running.
 * The portable exe is never asked: installing would add a second, installed copy.
 */
export async function checkForUpdate(hasUnsaved: () => string | null): Promise<void> {
  if (!isDesktop) return;
  try {
    if (await invoke<boolean>('is_portable')) return;
  } catch {
    return;
  }
  let update;
  try {
    update = await check();
  } catch {
    return; // no network, GitHub down, ... — try again next start
  }
  if (!update) return;

  const notes = update.body?.trim() ? `\n\n${update.body.trim()}` : '';
  const yes = await ask(
    `새 버전 ${update.version}이(가) 있습니다. (지금 ${update.currentVersion})${notes}\n\n지금 업데이트할까요?`,
    { title: 'MarkDownMap 업데이트', kind: 'info', okLabel: '업데이트', cancelLabel: '나중에' },
  );
  if (!yes) return;

  try {
    await update.download();
  } catch (e) {
    await message(`업데이트를 내려받지 못했습니다.\n${String(e)}`, { title: 'MarkDownMap 업데이트', kind: 'error' });
    return;
  }

  // Installing closes the app: unsaved work must be saved or given up first.
  const unsaved = hasUnsaved();
  if (unsaved) {
    const discard = await ask(
      `'${unsaved}'의 변경 내용을 저장하지 않았습니다.\n저장하지 않고 업데이트하면 변경 내용이 사라집니다.`,
      { title: 'MarkDownMap 업데이트', kind: 'warning', okLabel: '저장하지 않고 업데이트', cancelLabel: '취소' },
    );
    if (!discard) return; // offered again on the next start
  }
  await update.install(); // runs the installer, which closes and restarts the app
}
