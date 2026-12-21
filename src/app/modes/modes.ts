export type Mode = 'editor' | 'preview' | 'mindmap';

/**
 * The ways to view the open document (PRD C-2). Preview is the main one; the others are
 * "advanced modes", chosen from a drop-down next to the Preview button.
 */
export const MODES: { id: Mode; label: string }[] = [
  { id: 'preview', label: 'Preview' },
  { id: 'editor', label: 'Plain text' },
  { id: 'mindmap', label: 'MindMap' },
];

export const ADVANCED_MODES = MODES.filter((m) => m.id !== 'preview');

export const modeLabel = (mode: Mode) => MODES.find((m) => m.id === mode)!.label;
