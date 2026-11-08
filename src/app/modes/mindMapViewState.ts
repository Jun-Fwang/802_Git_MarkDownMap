/** Size of a preview panel the user resized by dragging (CSS pixels at 100% zoom). */
export interface PanelSize {
  width: number;
  height: number;
}

/** Per-document mind-map view state (stable node keys), kept while switching modes. */
export interface MindMapViewState {
  /** Collapsed nodes. */
  collapsed: Set<string>;
  /** Nodes shown as in-canvas preview panels. */
  panels: Set<string>;
  /** Panels the user resized; others use the default size. */
  panelSizes: Map<string, PanelSize>;
}

export const newMindMapViewState = (): MindMapViewState => ({
  collapsed: new Set(),
  panels: new Set(),
  panelSizes: new Map(),
});
