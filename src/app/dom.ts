/** Typing targets that handle their own keys and undo (inputs, the block editor). */
export const isTextInput = (target: EventTarget | null) =>
  target instanceof Element &&
  !!target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), .milkdown');
