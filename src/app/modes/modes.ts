export type Mode = 'editor' | 'preview' | 'mindmap';

/** The three ways to view the open document (PRD C-2), in toolbar order with their Ctrl+<key> shortcut. */
export const MODES: { id: Mode; label: string; key: string }[] = [
  { id: 'editor', label: 'Editor', key: '1' },
  { id: 'preview', label: 'Preview', key: '2' },
  { id: 'mindmap', label: 'MindMap', key: '3' },
];
