/** Size of a preview panel the user resized by dragging (CSS pixels at 100% zoom). */
export interface PanelSize {
  width: number;
  height: number;
}

/** Per-document mind-map view state (stable node keys), kept while switching modes. */
export interface MindMapViewState {
  /** Collapsed nodes; also the headings folded in the Preview (PRD P-13). */
  collapsed: Set<string>;
  /** Nodes shown as in-canvas preview panels. */
  panels: Set<string>;
  /** Panels the user resized; others use the default size. */
  panelSizes: Map<string, PanelSize>;
  /** Views of the document to tell when `collapsed` changes (a mind map and a preview side by side). */
  listeners: Set<() => void>;
}

/** Tells the other views of the document that `collapsed` changed (not `from`, the one that changed it). */
export function notifyCollapsed(state: MindMapViewState, from?: () => void) {
  for (const listener of state.listeners) if (listener !== from) listener();
}

export const newMindMapViewState = (): MindMapViewState => ({
  collapsed: new Set(),
  panels: new Set(),
  panelSizes: new Map(),
  listeners: new Set(),
});
