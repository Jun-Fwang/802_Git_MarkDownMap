// simple-mind-map's package.json points "types" at a folder it does not ship,
// so we declare the small surface we use. The MindMapAdapter (Phase 4) is the
// only place allowed to touch this API.

declare module 'simple-mind-map' {
  export interface MindMapNodeInstance {
    uid: string;
    group: { node: SVGGElement };
    getData(key: string): unknown;
  }

  export interface MindMapOptions {
    el: HTMLElement;
    data: unknown;
    layout?: string;
    theme?: string;
    isUseCustomNodeContent?: boolean;
    customCreateNodeContent?: (node: MindMapNodeInstance) => HTMLElement | null;
    beforeDragEnd?: (info: {
      overlapNodeUid: string;
      prevNodeUid: string;
      nextNodeUid: string;
      beingDragNodeList: MindMapNodeInstance[];
    }) => boolean | Promise<boolean>;
    [key: string]: unknown;
  }

  export default class MindMap {
    constructor(opt: MindMapOptions);
    static usePlugin(plugin: unknown, opt?: unknown): typeof MindMap;
    renderer: {
      findNodeByUid(uid: string): MindMapNodeInstance | null;
      /** Selected nodes, updated at once (the node_active event follows on a timer). */
      activeNodeList: MindMapNodeInstance[];
      /** A draw is in progress (new data in the middle of one leaves stale nodes behind). */
      isRendering: boolean;
      clearActiveNodeList(): void;
      addNodeToActiveList(node: MindMapNodeInstance): void;
      emitNodeActiveEvent(node: MindMapNodeInstance | null): void;
      moveNodeToCenter(node: MindMapNodeInstance, resetScale?: boolean): void;
    };
    view: {
      fit(): void;
      scale: number;
      translateXY(x: number, y: number): void;
      setScale(scale: number, cx: number, cy: number): void;
      enlarge(cx: number, cy: number, isTouchPad: boolean): void;
      narrow(cx: number, cy: number, isTouchPad: boolean): void;
    };
    opt: Record<string, unknown>;
    height: number;
    /** Client coordinates → coordinates inside the map container. */
    toPos(clientX: number, clientY: number): { x: number; y: number };
    execCommand(name: string, ...args: unknown[]): void;
    setThemeConfig(config: unknown, notRender?: boolean): void;
    updateConfig(opt: Record<string, unknown>): void;
    setData(data: unknown): void;
    setLayout(layout: string): void;
    resize(): void;
    on(event: string, fn: (...args: unknown[]) => void): void;
    off(event: string, fn: (...args: unknown[]) => void): void;
    destroy(): void;
  }
}

declare module 'simple-mind-map/src/plugins/Drag.js' {
  const Drag: unknown;
  export default Drag;
}
