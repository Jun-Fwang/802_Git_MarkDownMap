export type Mode = 'editor' | 'preview' | 'mindmap';

/** The three ways to view the open document (PRD C-2), in toolbar order with their Ctrl+<key> shortcut. */
export const MODES: { id: Mode; label: string; key: string }[] = [
  { id: 'preview', label: 'Preview', key: '1' },
  { id: 'mindmap', label: 'MindMap', key: '2' },
  { id: 'editor', label: 'Editor', key: '3' },
];
