/** Per-document mind-map view state (stable node keys), kept while switching modes. */
export interface MindMapViewState {
  /** Collapsed nodes. */
  collapsed: Set<string>;
  /** Nodes shown as in-canvas preview panels. */
  panels: Set<string>;
}

export const newMindMapViewState = (): MindMapViewState => ({ collapsed: new Set(), panels: new Set() });
