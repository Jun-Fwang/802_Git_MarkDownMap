import { useCallback, useContext, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import MindMap, { type MindMapNodeInstance } from 'simple-mind-map';
import Drag from 'simple-mind-map/src/plugins/Drag.js';
import './svgFastTranslate';
import { dropTargetFromDrag, navigate, stableKeys, type Direction } from '../../core/outline/navigation';
import { buildOutline, findNodeAtOffset, hasPreview, sliceRange, type OutlineNode } from '../../core/outline/outline';
import { renderMarkdown } from '../../core/markdown/render';
import {
  addChild,
  addSibling,
  deleteNode,
  moveNode,
  renameNode,
  setNodeStyle,
  type TextEdit,
  type TreeOpResult,
} from '../../core/treeOps/treeOps';
import { isTextInput } from '../dom';
import { ImageBaseContext, showLocalImages, type ImageBase } from '../localImages';
import { Icon } from '../Icon';
import { BlockList, type EditFlushHandle } from './BlockList';
import { notifyCollapsed, type MindMapViewState, type PanelSize } from './mindMapViewState';
import {
  branchStyle,
  MIND_MAP_THEMES,
  mindMapAccent,
  mindMapThemeConfig,
  NODE_COLORS,
  NODE_SHAPES,
  nodeStyleData,
  ON_COLOR_TEXT,
  readMindMapTheme,
  saveMindMapTheme,
  type MindMapThemeName,
} from './mindMapThemes';
import type { NodeStyle } from '../../core/outline/nodeStyle';
import { handleWheel, WheelClassifier } from './wheelGestures';

// (aliased: the hooks lint rule treats any use* call as a React hook)
const registerPlugin = MindMap.usePlugin.bind(MindMap);
registerPlugin(Drag);

const LAYOUTS = [
  ['mindMap', '마인드맵'],
  ['logicalStructure', '논리 구조'],
  ['organizationStructure', '조직도'],
  ['catalogOrganization', '목록'],
] as const;
type Layout = (typeof LAYOUTS)[number][0];

const LAYOUT_KEY = 'markdownmap.mindmapLayout';
const readLayout = (): Layout => {
  try {
    const saved = localStorage.getItem(LAYOUT_KEY);
    return LAYOUTS.some(([v]) => v === saved) ? (saved as Layout) : 'mindMap';
  } catch {
    return 'mindMap';
  }
};

/** Label for nodes created with Tab / Enter (renamed right away). */
const NEW_TOPIC = '새 주제';

const SHORTCUTS =
  '클릭: 선택 · 끌기: 옮기기 · 우클릭 드래그: 화면 이동 · 휠: 확대/축소 · Tab/Shift+Enter: 하위 주제 · Enter: 다음 주제 · F2/더블클릭: 이름 바꾸기 · 노드 우클릭 또는 🎨: 색/스타일 · Delete: 삭제 · 방향키: 이동 · Ctrl+Z: 실행 취소';

/** The parts of the library's Drag plugin instance that MindMapView adjusts. */
interface DragInternals {
  checkOverlapNode: () => void;
  isDragging: boolean;
}

interface MindMapData {
  data: {
    text: string;
    uid: string;
    hasPreview: boolean;
    expand: boolean;
    /** Rendered section when the node is shown as a preview panel. */
    panelHtml?: string;
    /** Size the user dragged the panel to (default size when absent). */
    panelSize?: PanelSize;
    /** Node style from the document (PRD D-9): bold label, dark text on a fill color. */
    bold?: boolean;
    colored?: boolean;
    /** Theme / node style fields the library reads (fillColor, lineColor, shape…). */
    [style: string]: unknown;
  };
  children: MindMapData[];
}

interface DataContext {
  text: string;
  keys: Map<string, string>;
  /** Stable keys of collapsed nodes. */
  collapsed: Set<string>;
  /** Stable keys of nodes shown as preview panels. */
  panels: Set<string>;
  /** Stable keys of resized panels → their size. */
  panelSizes: Map<string, PanelSize>;
  theme: MindMapThemeName;
  dark: boolean;
}

/** `branch`: index of the first-level branch the node is in (-1 for the root); `level`: 0 for the root. */
function toMindMapData(node: OutlineNode, ctx: DataContext, branch = -1, level = 0): MindMapData {
  const key = ctx.keys.get(node.id) ?? '';
  // A node shown as a panel already displays its whole section, so its children are hidden.
  const panel = ctx.panels.has(key) && hasPreview(node);
  const panelSize = panel ? ctx.panelSizes.get(key) : undefined;
  return {
    data: {
      text: node.title || '(빈 항목)',
      uid: node.id,
      hasPreview: hasPreview(node),
      expand: !panel && !ctx.collapsed.has(key),
      ...(panel ? { panelHtml: renderMarkdown(sliceRange(ctx.text, node.sectionRange)) } : {}),
      ...(panelSize ? { panelSize } : {}),
      ...branchStyle(ctx.theme, ctx.dark, branch, level),
      ...nodeStyleData(node.style),
      ...(node.style?.bold ? { bold: true } : {}),
      ...(node.style?.bg ? { colored: true } : {}),
    },
    children: node.children.map((c, i) => toMindMapData(c, ctx, level === 0 ? i : branch, level + 1)),
  };
}

/** Parent of an index-path id ("root/0/2" → "root/0"); null for the root. */
const parentId = (id: string) => (id.includes('/') ? id.slice(0, id.lastIndexOf('/')) : null);

const indexById = (node: OutlineNode, map = new Map<string, OutlineNode>()) => {
  map.set(node.id, node);
  node.children.forEach((c) => indexById(c, map));
  return map;
};

// Must match .mindmap-card in styles.css.
const CARD_WIDTH = 340;
const CARD_MAX_HEIGHT = 320;

interface Card {
  id: string;
  left: number;
  top: number;
}

interface Rename {
  id: string;
  initial: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

interface MindMapViewProps {
  text: string;
  fileName: string;
  onEdit: (edit: TextEdit) => void;
  getInitialAnchor: () => number;
  onAnchorChange: (offset: number) => void;
  handle: Ref<EditFlushHandle>;
  /** Dark theme in effect (PRD C-6). */
  dark: boolean;
  /** Collapsed nodes and preview panels, kept by the parent so they survive mode switches. */
  viewState: MindMapViewState;
}

/**
 * MindMap mode: the document's headings and lists as an editable mind map
 * (PRD M-1 ~ M-9). Every change — drag, Tab/Enter, rename, delete, card edits —
 * is made to the markdown text through treeOps; the library's own data is never
 * trusted, the map is simply redrawn from the re-parsed document.
 * Mounted only while visible: the library cannot lay out inside a hidden element.
 */
export function MindMapView({
  text,
  fileName,
  onEdit,
  getInitialAnchor,
  onAnchorChange,
  handle,
  dark,
  viewState,
}: MindMapViewProps) {
  const outline = useMemo(() => buildOutline(text, fileName), [text, fileName]);
  const nodesById = useMemo(() => indexById(outline), [outline]);
  const keys = useMemo(() => stableKeys(outline), [outline]);

  // Latest values for the library callbacks, which are registered once.
  const themeRef = useRef<MindMapThemeName>(readMindMapTheme());
  const imageBase = useContext(ImageBaseContext);
  const latest = useRef({ text, outline, nodesById, keys, fileName, onEdit, onAnchorChange, getInitialAnchor, dark, imageBase });
  useEffect(() => {
    latest.current = { text, outline, nodesById, keys, fileName, onEdit, onAnchorChange, getInitialAnchor, dark, imageBase };
  });

  const canvasRef = useRef<HTMLDivElement>(null);
  const mapElRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MindMap | null>(null);
  const [layout, setLayout] = useState<Layout>(readLayout);
  const [theme, setTheme] = useState<MindMapThemeName>(readMindMapTheme);
  /** Selected node (for the 🎨 button); the keyboard uses the library's live selection. */
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [palette, setPalette] = useState<{ id: string; left: number; top: number } | null>(null);
  const [cards, setCards] = useState<Card[]>([]);
  const [rename, setRename] = useState<Rename | null>(null);
  /**
   * Stable key of the node whose preview panel is open over the whole window (PRD M-16).
   * Node ids are index paths, so after an edit the same id may name another node.
   */
  const [fullscreen, setFullscreen] = useState<string | null>(null);
  const fullscreenNode = useMemo(() => {
    if (fullscreen === null) return null;
    for (const [id, key] of keys) if (key === fullscreen) return nodesById.get(id) ?? null;
    return null;
  }, [fullscreen, keys, nodesById]);
  const fullscreenRef = useRef<string | null>(null);
  const fullscreenHandle = useRef<EditFlushHandle | null>(null);
  useEffect(() => {
    fullscreenRef.current = fullscreenNode ? fullscreen : null;
  });
  const [wheelLog, setWheelLog] = useState<string[] | null>(null);
  const wheelLogOn = useRef(false);
  const renameRef = useRef<RenameBoxHandle>(null);
  const cardHandles = useRef(new Map<string, EditFlushHandle>());
  const shared = useRef(viewState);
  const collapsed = useRef(viewState.collapsed);
  /** This view's listener for folds made elsewhere (not called for its own changes). */
  const foldListener = useRef<(() => void) | undefined>(undefined);
  const panels = useRef(viewState.panels);
  const panelSizes = useRef(viewState.panelSizes);
  /** Mind-map data for the current document, collapsed nodes and preview panels. */
  const currentData = useCallback(() => {
    const { text, outline, keys, dark } = latest.current;
    return toMindMapData(outline, {
      text,
      keys,
      collapsed: collapsed.current,
      panels: panels.current,
      panelSizes: panelSizes.current,
      theme: themeRef.current,
      dark,
    });
  }, []);
  const selected = useRef<string | null>(null);
  /**
   * Node to select (and maybe rename) after the next redraw. `anchor`: where the node's
   * top-left corner was on screen; the view is moved so it stays there (a resized panel
   * on a left branch would otherwise jump, as the layout keeps its right edge in place).
   */
  const pending = useRef<{ id: string; rename: boolean; anchor?: { left: number; top: number } } | null>(null);

  useImperativeHandle(handle, () => ({
    flush: () => {
      renameRef.current?.commit();
      cardHandles.current.forEach((h) => h.flush());
      fullscreenHandle.current?.flush();
    },
  }));

  // ----- geometry ---------------------------------------------------------------------

  const nodeRect = useCallback((id: string) => {
    const node = mapRef.current?.renderer.findNodeByUid(id);
    const box = canvasRef.current?.getBoundingClientRect();
    if (!node || !box) return null;
    const r = node.group.node.getBoundingClientRect();
    return { left: r.left - box.left, top: r.top - box.top, width: r.width, height: r.height, box };
  }, []);

  // Card position just right of its node, kept inside the canvas (PRD D-8).
  const anchorOf = useCallback(
    (id: string) => {
      const r = nodeRect(id);
      if (!r) return null;
      const left = Math.min(r.left + r.width + 8, r.box.width - CARD_WIDTH - 8);
      const top = Math.min(r.top, r.box.height - CARD_MAX_HEIGHT - 8);
      return { left: Math.max(8, left), top: Math.max(8, top) };
    },
    [nodeRect],
  );

  const toggleCard = useCallback(
    (id: string) =>
      setCards((prev) => {
        if (prev.some((c) => c.id === id)) return prev.filter((c) => c.id !== id);
        const pos = anchorOf(id);
        return pos ? [...prev, { id, ...pos }] : prev;
      }),
    [anchorOf],
  );

  /** Shows a node as an in-canvas preview of its whole section, or back as a plain node. */
  const togglePanel = useCallback(
    (id: string) => {
      const key = latest.current.keys.get(id);
      if (key === undefined) return;
      if (panels.current.has(key)) panels.current.delete(key);
      else panels.current.add(key);
      pending.current = { id, rename: false };
      mapRef.current?.setData(currentData());
    },
    [currentData],
  );
  /** Keeps the size a panel was dragged to (null: back to the default) and lays the map out again. */
  const resizePanel = useCallback(
    (id: string, size: PanelSize | null) => {
      const key = latest.current.keys.get(id);
      if (key === undefined) return;
      if (size) panelSizes.current.set(key, size);
      else panelSizes.current.delete(key);
      const r = contentRect(mapRef.current?.renderer.findNodeByUid(id));
      pending.current = { id, rename: false, anchor: r ? { left: r.left, top: r.top } : undefined };
      mapRef.current?.setData(currentData());
    },
    [currentData],
  );
  const togglePanelRef = useRef(togglePanel);
  const resizePanelRef = useRef(resizePanel);
  useEffect(() => {
    togglePanelRef.current = togglePanel;
    resizePanelRef.current = resizePanel;
  });

  // ----- selection, editing ---------------------------------------------------------------

  const selectNode = useCallback((id: string, ensureVisible: boolean) => {
    const map = mapRef.current;
    const node = map?.renderer.findNodeByUid(id);
    if (!map || !node) return;
    map.renderer.clearActiveNodeList();
    map.renderer.addNodeToActiveList(node);
    map.renderer.emitNodeActiveEvent(node);
    if (ensureVisible) {
      const r = node.group.node.getBoundingClientRect();
      const box = canvasRef.current!.getBoundingClientRect();
      if (r.left < box.left || r.right > box.right || r.top < box.top || r.bottom > box.bottom) {
        map.renderer.moveNodeToCenter(node, false);
      }
    }
  }, []);

  const startRename = useCallback(
    (id: string) => {
      const { text, nodesById } = latest.current;
      const node = nodesById.get(id);
      // The virtual root is the file name, not text in the document.
      if (!node || (node.kind === 'root' && node.depth === 0)) return;
      const r = nodeRect(id);
      if (!r) return;
      const initial = node.labelRange
        ? text.slice(node.labelRange[0], node.labelRange[1]).replace(/\s*\n\s*/g, ' ')
        : '';
      setRename({ id, initial, left: r.left, top: r.top, width: Math.max(r.width + 24, 180), height: r.height });
    },
    [nodeRect],
  );

  /** Applies a treeOps result to the document and remembers which node to select afterwards. */
  const apply = useCallback((result: TreeOpResult | null, thenRename = false) => {
    if (!result) return;
    const { fileName, onEdit } = latest.current;
    const next = buildOutline(result.text, fileName);
    pending.current = { id: findNodeAtOffset(next, result.focus).id, rename: thenRename };
    onEdit(result.edit);
  }, []);

  const finishRename = useCallback(
    (value: string | null) => {
      const current = rename;
      setRename(null);
      if (!current || value === null || value === current.initial) return;
      const { text, outline } = latest.current;
      apply(renameNode(text, outline, current.id, value));
    },
    [rename, apply],
  );

  /** Opens the style palette for a node at a canvas position, kept inside the canvas. */
  const openPalette = useCallback((id: string, left: number, top: number) => {
    const n = latest.current.nodesById.get(id);
    const box = canvasRef.current?.getBoundingClientRect();
    if (!n || !(n.labelRange || n.styleRange) || !box) return;
    setPalette({
      id,
      left: Math.max(8, Math.min(left, box.width - PALETTE_SIZE.width - 8)),
      top: Math.max(8, Math.min(top, box.height - PALETTE_SIZE.height - 8)),
    });
  }, []);

  // ----- the library instance ------------------------------------------------------------

  const initialLayout = useRef(layout);
  useEffect(() => {
    let map: MindMap | null = null;
    const state = shared.current;
    const wheelClassifier = new WheelClassifier();
    let initialized = false;

    // The Drag plugin looks for the node under the dragged one at most every 300 ms
    // and never re-checks on release, so a quick drop landed nowhere. Check more often
    // while dragging, and once more right before the plugin handles the release
    // (capture phase runs before its window "mouseup" listener).
    let onReleaseCapture: (() => void) | null = null;
    const fixDropDetection = (m: MindMap) => {
      const drag = (m as unknown as { drag?: DragInternals }).drag;
      if (!drag) return;
      const checkNow = (Drag as unknown as { prototype: DragInternals }).prototype.checkOverlapNode.bind(drag);
      let last = 0;
      drag.checkOverlapNode = () => {
        const now = performance.now();
        if (now - last < 50) return;
        last = now;
        checkNow();
      };
      onReleaseCapture = () => {
        if (drag.isDragging) checkNow();
      };
      window.addEventListener('mouseup', onReleaseCapture, true);
    };
    const unfixDropDetection = () => {
      if (onReleaseCapture) window.removeEventListener('mouseup', onReleaseCapture, true);
    };
    const onResize = () => map?.resize();
    const followView = () =>
      setCards((prev) =>
        prev.flatMap((c) => {
          const pos = anchorOf(c.id);
          return pos ? [{ id: c.id, ...pos }] : [];
        }),
      );
    // Redraw asked for while the library was still drawing (see expand_btn_click).
    let redrawAfterRender = false;
    // Headings folded or unfolded in a preview of the same document (PRD P-13).
    const onFoldElsewhere = () => {
      if (map?.renderer.isRendering) redrawAfterRender = true;
      else map?.setData(currentData());
    };
    const onRenderEnd = () => {
      if (redrawAfterRender) {
        redrawAfterRender = false;
        map?.setData(currentData());
        return;
      }
      followView();
      if (!initialized) {
        initialized = true;
        // Open at the part of the document the user was looking at (PRD C-3).
        const anchor = latest.current.getInitialAnchor();
        // The node there may be hidden (inside a collapsed node or a preview panel):
        // use its nearest ancestor that is on the canvas.
        let id: string | null = findNodeAtOffset(latest.current.outline, anchor).id;
        while (id && !map?.renderer.findNodeByUid(id)) id = parentId(id);
        const shown = id ? map?.renderer.findNodeByUid(id) : null;
        if (anchor > 0 && id && id !== 'root' && shown) {
          selectNode(id, false);
          map?.renderer.moveNodeToCenter(shown, false);
        }
        return;
      }
      const next = pending.current;
      pending.current = null;
      if (next) {
        const moved = next.anchor && map?.renderer.findNodeByUid(next.id);
        if (moved && next.anchor) {
          const r = contentRect(moved)!;
          map?.view.translateXY(next.anchor.left - r.left, next.anchor.top - r.top);
        }
        // A resized panel stays put even if it now reaches past the window edge.
        selectNode(next.id, !next.anchor);
        if (next.rename) startRename(next.id);
      } else if (selected.current && latest.current.nodesById.has(selected.current)) {
        selectNode(selected.current, false);
      }
    };

    // Created on the next tick: destroying an instance during its first async
    // render throws inside the library (Phase 0 finding), e.g. under StrictMode.
    const timer = setTimeout(() => {
      map = new MindMap({
        el: mapElRef.current!,
        data: currentData(),
        layout: initialLayout.current,
        themeConfig: mindMapThemeConfig(themeRef.current, latest.current.dark),
        isUseCustomNodeContent: true,
        customCreateNodeContent: (node: MindMapNodeInstance) =>
          createNodeContent(node, {
            onPreview: toggleCard,
            onTogglePanel: (id) => togglePanelRef.current(id),
            onResizePanel: (id, size) => resizePanelRef.current(id, size),
            onFullscreen: (id) => setFullscreen(latest.current.keys.get(id) ?? null),
            imageBase: () => latest.current.imageBase,
          }),
        // The library's own width handles (invisible 4 px strips on a node's sides) only
        // widen the node box, never its custom HTML: a panel's content stayed narrow
        // (UPDATE_NEEDS round 2). Panels have their own edge/corner handles instead.
        enableDragModifyNodeWidth: false,
        // Right-button drag moves the canvas. Wheel input (wheelGestures.ts): the mouse
        // wheel zooms around the pointer; on a touchpad two fingers pan and a pinch zooms.
        useLeftKeySelectionRightKeyDrag: true,
        customHandleMousewheel: (e: WheelEvent) => {
          if (!map) return;
          const m = map;
          const kind = handleWheel(
            {
              view: m.view,
              toPos: (x, y) => m.toPos(x, y),
              minScale: Number(m.opt.minZoomRatio ?? 20) / 100,
              maxScale: Number(m.opt.maxZoomRatio ?? 400) / 100,
              pageHeight: m.height,
            },
            wheelClassifier,
            e,
          );
          if (wheelLogOn.current) {
            const label = { pan: '이동', pinch: '핀치', notch: '휠' }[kind];
            const legacy = (e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY;
            const line = `${label}  ${e.deltaX.toFixed(1)}  ${e.deltaY.toFixed(1)}  ${legacy ?? '-'}  ${e.ctrlKey ? 'ctrl' : '-'}  ${e.deltaMode}`;
            setWheelLog((prev) => [line, ...(prev ?? [])].slice(0, 12));
          }
        },
        // The library must not change its own data: its shortcuts, text editor and
        // quick-add button are off, and drops are turned into treeOps moves.
        customCheckEnableShortcut: () => false,
        beforeTextEdit: () => false,
        isShowCreateChildBtnIcon: false,
        // Selection / hover outline in the app accent color.
        hoverRectColor: mindMapAccent(latest.current.dark),
        hoverRectPadding: 3,
        beforeDragEnd: ({ overlapNodeUid, prevNodeUid, nextNodeUid, beingDragNodeList }) => {
          const target = dropTargetFromDrag({ overlapNodeUid, prevNodeUid, nextNodeUid });
          if (target && beingDragNodeList.length === 1) {
            const { text, outline } = latest.current;
            const result = moveNode(text, outline, String(beingDragNodeList[0].getData('uid')), target);
            // After the library has finished its own drag cleanup.
            setTimeout(() => apply(result), 0);
          }
          return true; // always cancel the library's own move
        },
      });
      map.on('node_active', (node) => {
        const id = node ? String((node as MindMapNodeInstance).getData('uid')) : null;
        selected.current = id;
        setSelectedId(id);
        const n = id ? latest.current.nodesById.get(id) : undefined;
        if (n) latest.current.onAnchorChange(n.sectionRange[0]);
      });
      map.on('node_dblclick', (node) => startRename(String((node as MindMapNodeInstance).getData('uid'))));
      // Right-click on a node: its style palette at the pointer (the library selects the node first).
      map.on('node_contextmenu', (e, node) => {
        const ev = e as MouseEvent;
        const box = canvasRef.current?.getBoundingClientRect();
        if (!box) return;
        openPalette(String((node as MindMapNodeInstance).getData('uid')), ev.clientX - box.left, ev.clientY - box.top);
      });
      map.on('expand_btn_click', (node) => {
        // Read the new state after the library has toggled it.
        setTimeout(() => {
          const n = node as MindMapNodeInstance;
          const key = latest.current.keys.get(String(n.getData('uid')));
          if (key === undefined) return;
          if (n.getData('expand')) collapsed.current.delete(key);
          else collapsed.current.add(key);
          notifyCollapsed(shared.current, onFoldElsewhere);
          // Expanding a preview panel shows its children again as nodes. The library is
          // still drawing the expanded node at this point; new data in the middle of that
          // left both trees on the canvas (every node twice), so redraw once it is done.
          if (n.getData('expand') && panels.current.delete(key)) {
            if (map?.renderer.isRendering) redrawAfterRender = true;
            else map?.setData(currentData());
          }
        }, 0);
      });
      foldListener.current = onFoldElsewhere;
      shared.current.listeners.add(onFoldElsewhere);
      map.on('view_data_change', followView);
      map.on('node_tree_render_end', onRenderEnd);
      mapRef.current = map;
      window.addEventListener('resize', onResize);
      fixDropDetection(map);
    }, 0);
    return () => {
      clearTimeout(timer);
      state.listeners.delete(onFoldElsewhere);
      unfixDropDetection();
      window.removeEventListener('resize', onResize);
      map?.destroy();
      mapRef.current = null;
    };
  }, [anchorOf, toggleCard, selectNode, startRename, apply, currentData, openPalette]);

  // The document changed (an edit here, in a card, or undo): redraw from the new outline.
  const firstOutline = useRef(true);
  useEffect(() => {
    if (firstOutline.current) {
      firstOutline.current = false;
      return;
    }
    mapRef.current?.setData(currentData());
  }, [outline, keys, currentData]);

  // App theme or mind-map theme switched while the map is open.
  const firstDark = useRef(true);
  useEffect(() => {
    if (firstDark.current) {
      firstDark.current = false;
      return;
    }
    themeRef.current = theme;
    mapRef.current?.updateConfig({ hoverRectColor: mindMapAccent(dark) });
    mapRef.current?.setThemeConfig(mindMapThemeConfig(theme, dark));
    // Branch colors are node data: redraw with them.
    mapRef.current?.setData(currentData());
  }, [dark, theme, currentData]);

  // ----- node style palette (PRD M-10) -------------------------------------------------------

  /** Styles live on the node's own line, so the virtual root (file name) and empty items cannot have one. */
  const canStyle = (id: string | null) => {
    const n = id ? nodesById.get(id) : undefined;
    return !!n && !!(n.labelRange || n.styleRange);
  };
  const applyStyle = useCallback(
    (id: string, style: NodeStyle, withDescendants: boolean) => {
      const { text, outline } = latest.current;
      apply(setNodeStyle(text, outline, id, style, withDescendants));
    },
    [apply],
  );

  // ----- keyboard (XMind-style, PRD M-5) ----------------------------------------------------

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTextInput(e.target)) return;
      // A panel open over the window owns the keyboard (Esc closes it there).
      if (fullscreenRef.current) return;
      // The library announces a click selection (node_active) on a timer, so a key pressed
      // right after the click would still see the old selection: read the live list first.
      const active = mapRef.current?.renderer.activeNodeList;
      const id = active ? (active.length === 1 ? String(active[0].getData('uid')) : null) : selected.current;
      if (!id) return;
      const { text, outline, nodesById, keys } = latest.current;
      const node = nodesById.get(id);
      if (!node) return;
      const arrows: Record<string, Direction> = {
        ArrowUp: 'up',
        ArrowDown: 'down',
        ArrowLeft: 'left',
        ArrowRight: 'right',
      };
      if (e.key in arrows) {
        e.preventDefault();
        const target = navigate(outline, id, arrows[e.key]);
        const key = keys.get(id) ?? '';
        if (arrows[e.key] === 'right' && target !== id && collapsed.current.has(key)) {
          // Right on a collapsed node expands it first (as in XMind).
          collapsed.current.delete(key);
          notifyCollapsed(shared.current, foldListener.current);
          pending.current = { id: target, rename: false };
          panels.current.delete(key);
          mapRef.current?.setData(currentData());
        } else {
          selectNode(target, true);
        }
      } else if (e.key === 'Tab' || (e.key === 'Enter' && e.shiftKey)) {
        // Tab or Shift+Enter: new child.
        e.preventDefault();
        // Show the new child: expand the node and turn a preview panel back into a node.
        if (collapsed.current.delete(keys.get(id) ?? '')) notifyCollapsed(shared.current, foldListener.current);
        panels.current.delete(keys.get(id) ?? '');
        apply(addChild(text, outline, id, NEW_TOPIC), true);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        apply(
          node.kind === 'root' ? addChild(text, outline, id, NEW_TOPIC) : addSibling(text, outline, id, NEW_TOPIC),
          true,
        );
      } else if (e.key === 'F2') {
        e.preventDefault();
        startRename(id);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        apply(deleteNode(text, outline, id));
      } else if (e.key === 'Escape') {
        mapRef.current?.execCommand('CLEAR_ACTIVE_NODE');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [apply, selectNode, startRename, currentData]);

  // Hidden wheel diagnostics (Ctrl+Alt+W): what each wheel / touchpad event carried and
  // how it was taken, to tune wheelGestures.ts on real devices.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.altKey && (e.key === 'w' || e.key === 'W')) {
        e.preventDefault();
        wheelLogOn.current = !wheelLogOn.current;
        setWheelLog(wheelLogOn.current ? [] : null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const changeLayout = (value: Layout) => {
    setLayout(value);
    mapRef.current?.setLayout(value);
    try {
      localStorage.setItem(LAYOUT_KEY, value);
    } catch {
      // Not persisted; fine.
    }
  };

  return (
    // Right-button drag pans the canvas, so the browser's context menu stays closed.
    <div className="mindmap" data-mm-theme={theme} ref={canvasRef} onContextMenu={(e) => e.preventDefault()}>
      {/* The library owns this element (destroy() clears its innerHTML); React content lives beside it. */}
      <div className="mindmap-canvas" ref={mapElRef} />
      {wheelLog && (
        <div className="mindmap-wheel-debug" aria-label="휠 입력 진단">
          <div>휠 진단 (Ctrl+Alt+W로 닫기) · 종류 dx dy wheelDeltaY ctrl mode</div>
          {wheelLog.length === 0 ? <div>마인드맵 위에서 휠/터치패드를 움직여 보세요</div> : null}
          {wheelLog.map((line, i) => (
            <div key={i}>{line}</div>
          ))}
        </div>
      )}
      <div className="mindmap-toolbar">
        <select value={layout} onChange={(e) => changeLayout(e.target.value as Layout)} aria-label="레이아웃">
          {LAYOUTS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <select
          value={theme}
          onChange={(e) => {
            const value = e.target.value as MindMapThemeName;
            setTheme(value);
            saveMindMapTheme(value);
          }}
          aria-label="테마"
          title="마인드맵 테마"
        >
          {MIND_MAP_THEMES.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <button
          className="icon-btn"
          disabled={!canStyle(selectedId)}
          onClick={(e) => {
            if (!selectedId) return;
            if (palette) return setPalette(null);
            const box = canvasRef.current!.getBoundingClientRect();
            const r = e.currentTarget.getBoundingClientRect();
            openPalette(selectedId, r.right - box.left - PALETTE_SIZE.width, r.bottom - box.top + 6);
          }}
          title="선택한 노드의 색/스타일 (노드 우클릭)"
          aria-label="노드 색/스타일"
        >
          🎨
        </button>
        <button className="icon-btn" onClick={() => mapRef.current?.view.fit()} title="전체 보기">
          <Icon name="fit" />
        </button>
        <span className="icon-btn mindmap-help" title={SHORTCUTS} aria-label={SHORTCUTS}>
          ?
        </span>
      </div>
      {palette && nodesById.get(palette.id) && (
        <StylePalette
          key={palette.id}
          style={nodesById.get(palette.id)!.style ?? {}}
          hasChildren={nodesById.get(palette.id)!.children.length > 0}
          left={palette.left}
          top={palette.top}
          onApply={(style, withDescendants) => applyStyle(palette.id, style, withDescendants)}
          onClose={() => setPalette(null)}
        />
      )}
      {rename && (
        <RenameBox
          key={rename.id}
          initial={rename.initial}
          style={{ left: rename.left, top: rename.top, width: rename.width, minHeight: rename.height }}
          onDone={finishRename}
          handle={renameRef}
        />
      )}
      {cards.map((card) => {
        const node = nodesById.get(card.id);
        if (!node) return null;
        return (
          <div key={card.id} className="mindmap-card" style={{ left: card.left, top: card.top }}>
            <div className="mindmap-card-header">
              <span>{node.title || '(빈 항목)'}</span>
              <button className="icon-btn" onClick={() => toggleCard(card.id)} title="닫기">
                <Icon name="close" />
              </button>
            </div>
            <div className="mindmap-card-body">
              <BlockList
                text={text}
                range={node.sectionRange}
                onEdit={onEdit}
                handle={(h: EditFlushHandle | null) => {
                  if (h) cardHandles.current.set(card.id, h);
                  else cardHandles.current.delete(card.id);
                }}
              />
            </div>
          </div>
        );
      })}
      {/* Gone from the document (deleted, or its heading removed): nothing to show. */}
      {fullscreen !== null && fullscreenNode && (
        <FullscreenPanel
          key={fullscreen}
          title={fullscreenNode.title || '(빈 항목)'}
          text={text}
          range={fullscreenNode.sectionRange}
          onEdit={onEdit}
          flushRef={fullscreenHandle}
          onClose={() => setFullscreen(null)}
        />
      )}
    </div>
  );
}

// ----- preview panel over the whole window (PRD M-16) ----------------------------------------

/**
 * A preview panel's section shown over the whole app window. Blocks are edited in
 * place as in Preview mode (double-click); Esc (when not editing) or ✕ closes it and
 * keeps any edit in progress.
 */
function FullscreenPanel({
  title,
  text,
  range,
  onEdit,
  flushRef,
  onClose,
}: {
  title: string;
  text: string;
  range: [number, number];
  onEdit: (edit: TextEdit) => void;
  /** Also the view's handle, so switching mode/file while editing here keeps the edit. */
  flushRef: React.RefObject<EditFlushHandle | null>;
  onClose: () => void;
}) {
  const close = useCallback(() => {
    flushRef.current?.flush();
    onClose();
  }, [flushRef, onClose]);
  useEffect(() => {
    // A block editor stops its own Esc (it ends editing there first).
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);
  return (
    <div className="mindmap-fullscreen" role="dialog" aria-label={`${title} 전체 화면`}>
      <div className="mindmap-fullscreen-header">
        <span>{title}</span>
        <span className="mindmap-fullscreen-hint">블록 클릭: 편집 · Esc: 닫기</span>
        <button className="icon-btn" onClick={close} title="닫기 (Esc)" aria-label="전체 화면 닫기">
          <Icon name="close" />
        </button>
      </div>
      <div className="mindmap-fullscreen-body">
        <BlockList text={text} range={range} onEdit={onEdit} handle={flushRef} />
      </div>
    </div>
  );
}

// ----- rename box ---------------------------------------------------------------------------

interface RenameBoxHandle {
  commit(): void;
}

/** Inline label editor over a node: Enter / click away saves, Esc cancels. */
function RenameBox({
  initial,
  style,
  onDone,
  handle,
}: {
  initial: string;
  style: React.CSSProperties;
  onDone: (value: string | null) => void;
  handle: Ref<RenameBoxHandle>;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  const finish = (value: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(value);
  };
  useImperativeHandle(handle, () => ({ commit: () => finish(inputRef.current?.value ?? null) }));
  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);
  return (
    <input
      ref={inputRef}
      className="mindmap-rename"
      style={style}
      defaultValue={initial}
      aria-label="주제 이름"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          finish(e.currentTarget.value);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          finish(null);
        }
      }}
      onBlur={(e) => finish(e.currentTarget.value)}
    />
  );
}

// ----- node content & theme ---------------------------------------------------------------

/**
 * The library measures every custom node's HTML on every redraw (one forced layout
 * per node: ~2 s for 1,000 nodes, PRD §6). A node's size depends only on its label,
 * its 📄 button and whether it is the root, so sizes are cached by that key and a
 * redraw after an edit only measures new or renamed nodes.
 */
const measuredSizes = new Map<string, { width: number; height: number }>();
let measuringCached = false;
function cacheNodeMeasurements(node: MindMapNodeInstance) {
  if (measuringCached) return;
  measuringCached = true;
  const proto = Object.getPrototypeOf(node) as {
    measureCustomNodeContentSize: (content: HTMLElement) => { width: number; height: number };
  };
  const measure = proto.measureCustomNodeContentSize;
  proto.measureCustomNodeContentSize = function (this: unknown, content: HTMLElement) {
    const key = content.dataset?.measureKey;
    const hit = key ? measuredSizes.get(key) : undefined;
    if (hit) return hit;
    const size = measure.call(this, content);
    if (key && size.width > 0) measuredSizes.set(key, size);
    return size;
  };
}

function nodeButton(label: string, title: string, onClick: () => void): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.className = 'mm-node-btn';
  btn.textContent = label;
  btn.title = title;
  btn.setAttribute('aria-label', title);
  // Keep the library from treating the press as a node drag/select/rename.
  btn.addEventListener('mousedown', (e) => e.stopPropagation());
  btn.addEventListener('dblclick', (e) => e.stopPropagation());
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    onClick();
  });
  return btn;
}

interface NodeActions {
  onPreview: (id: string) => void;
  onTogglePanel: (id: string) => void;
  /** A panel was dragged to a new size (null: reset to the default size). */
  onResizePanel: (id: string, size: PanelSize | null) => void;
  /** Open the panel's section over the whole window. */
  onFullscreen: (id: string) => void;
  /** Where the document's file is, for its local images (PRD P-16). */
  imageBase: () => ImageBase;
}

// Limits for a resized preview panel (CSS pixels at 100% zoom).
const PANEL_MIN = { width: 220, height: 120 };
const PANEL_MAX = { width: 1600, height: 1400 };
const clamp = (v: number, min: number, max: number) => Math.round(Math.min(max, Math.max(min, v)));

type ResizeEdge = 'right' | 'bottom' | 'corner';

/**
 * Handle that resizes a preview panel by dragging: its right edge (width), bottom
 * edge (height) or bottom-right corner (both). The panel, the foreignObject holding
 * it and the selection outline follow the pointer live; on release the size is
 * handed to the view, which lays the map out again around the new size.
 * Double-click puts the panel back to its default size.
 */
function createPanelResizeHandle(panel: HTMLElement, uid: string, actions: NodeActions, edge: ResizeEdge) {
  const handle = document.createElement('div');
  handle.className = `mm-panel-resize mm-panel-resize-${edge}`;
  handle.title = '드래그해서 크기 조절 (더블클릭: 기본 크기)';
  handle.setAttribute(
    'aria-label',
    { right: '프리뷰 창 폭 조절', bottom: '프리뷰 창 높이 조절', corner: '프리뷰 창 크기 조절' }[edge],
  );
  handle.addEventListener('dblclick', (e) => {
    e.stopPropagation();
    actions.onResizePanel(uid, null);
  });
  handle.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    // Not a node drag / selection in the library.
    e.stopPropagation();
    e.preventDefault();
    const start = panel.getBoundingClientRect();
    // The map may be zoomed: screen pixels → panel pixels.
    const scale = start.width / panel.offsetWidth || 1;
    const startW = panel.offsetWidth;
    const startH = panel.offsetHeight;
    const holder = panel.closest('foreignObject');
    // The library's selection / hover outline around the node (drawn 3 px outside it).
    const outline = holder?.parentElement?.querySelector<SVGRectElement>('rect.smm-hover-node') ?? null;
    const pad = outline ? (Number(outline.getAttribute('width')) - Number(holder?.getAttribute('width'))) / 2 : 0;
    const size = { width: startW, height: startH };
    panel.classList.add('resizing');
    if (holder) holder.style.overflow = 'visible';
    const onMove = (ev: MouseEvent) => {
      if (edge !== 'bottom') {
        size.width = clamp(startW + (ev.clientX - e.clientX) / scale, PANEL_MIN.width, PANEL_MAX.width);
      }
      if (edge !== 'right') {
        size.height = clamp(startH + (ev.clientY - e.clientY) / scale, PANEL_MIN.height, PANEL_MAX.height);
      }
      applyPanelSize(panel, size);
      if (holder) {
        holder.setAttribute('width', String(Math.max(size.width, startW)));
        holder.setAttribute('height', String(Math.max(size.height, startH)));
      }
      if (outline && Number.isFinite(pad)) {
        outline.setAttribute('width', String(size.width + 2 * pad));
        outline.setAttribute('height', String(size.height + 2 * pad));
      }
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove, true);
      window.removeEventListener('mouseup', onUp, true);
      panel.classList.remove('resizing');
      if (size.width !== startW || size.height !== startH) actions.onResizePanel(uid, { ...size });
      else if (holder) holder.style.overflow = '';
    };
    window.addEventListener('mousemove', onMove, true);
    window.addEventListener('mouseup', onUp, true);
  });
  return handle;
}

/** Screen box of a node's own content (without the selection outline drawn around it). */
function contentRect(node: MindMapNodeInstance | null | undefined) {
  if (!node) return null;
  return (node.group.node.querySelector('foreignObject') ?? node.group.node).getBoundingClientRect();
}

function applyPanelSize(panel: HTMLElement, size: PanelSize) {
  panel.style.width = `${size.width}px`;
  panel.style.height = `${size.height}px`;
  panel.classList.add('sized');
}

/** A node shown as a preview panel: its title, a button back to a plain node, and the rendered section. */
function createPanelContent(node: MindMapNodeInstance, html: string, actions: NodeActions) {
  const { onTogglePanel, onFullscreen } = actions;
  const uid = String(node.getData('uid'));
  const panel = document.createElement('div');
  panel.className = 'mm-panel';
  const size = node.getData('panelSize') as PanelSize | undefined;
  if (size) applyPanelSize(panel, size);
  const header = document.createElement('div');
  header.className = 'mm-panel-header';
  const title = document.createElement('span');
  title.textContent = String(node.getData('text'));
  header.appendChild(title);
  const tools = document.createElement('span');
  tools.className = 'mm-panel-tools';
  tools.append(
    nodeButton('⛶', '창 전체로 크게 보기 (편집 가능)', () => onFullscreen(uid)),
    nodeButton('⤺', '노드로 되돌리기 (하위 노드 다시 보기)', () => onTogglePanel(uid)),
  );
  header.appendChild(tools);
  const body = document.createElement('div');
  body.className = 'markdown-body mm-panel-body';
  body.innerHTML = html; // rendered by remark-rehype without raw HTML (safe)
  showLocalImages(body, actions.imageBase());
  // Inside the panel: scroll and select text instead of dragging the node or zooming the map.
  body.addEventListener('mousedown', (e) => e.stopPropagation());
  body.addEventListener('dblclick', (e) => e.stopPropagation());
  body.addEventListener('wheel', (e) => {
    // A pinch (Ctrl+wheel) still zooms the map; scrolling scrolls the panel when it can.
    if (!e.ctrlKey && !e.metaKey && body.scrollHeight > body.clientHeight) e.stopPropagation();
  });
  panel.append(
    header,
    body,
    createPanelResizeHandle(panel, uid, actions, 'right'),
    createPanelResizeHandle(panel, uid, actions, 'bottom'),
    createPanelResizeHandle(panel, uid, actions, 'corner'),
  );
  return panel;
}

function createNodeContent(node: MindMapNodeInstance, actions: NodeActions): HTMLElement {
  const { onPreview, onTogglePanel } = actions;
  cacheNodeMeasurements(node);
  const panelHtml = node.getData('panelHtml');
  if (typeof panelHtml === 'string') return createPanelContent(node, panelHtml, actions);
  const isRoot = (node as unknown as { isRoot: boolean }).isRoot;
  const wrap = document.createElement('div');
  const bold = !!node.getData('bold');
  wrap.className = 'mm-node' + (isRoot ? ' root' : '') + (bold ? ' bold' : '');
  if (node.getData('colored')) wrap.style.color = ON_COLOR_TEXT;
  wrap.dataset.measureKey = `${isRoot ? 'r' : 'n'}|${bold ? 'b' : ''}|${node.getData('hasPreview') ? 1 : 0}|${String(node.getData('text'))}`;
  const label = document.createElement('span');
  label.textContent = String(node.getData('text'));
  wrap.appendChild(label);
  if (node.getData('hasPreview')) {
    const uid = String(node.getData('uid'));
    wrap.appendChild(nodeButton('📄', '하위 내용 미리보기', () => onPreview(uid)));
    wrap.appendChild(nodeButton('▣', '하위 내용을 포함한 프리뷰로 변경', () => onTogglePanel(uid)));
  }
  return wrap;
}

// ----- style palette ---------------------------------------------------------------------------

/** Must match .mm-palette in styles.css (height: the tallest it gets). */
const PALETTE_SIZE = { width: 236, height: 210 };

/**
 * Color / bold / shape for one node (or its subtree). Every click applies at once
 * as one edit to the markdown (one undo step).
 */
function StylePalette({
  style,
  hasChildren,
  left,
  top,
  onApply,
  onClose,
}: {
  style: NodeStyle;
  hasChildren: boolean;
  left: number;
  top: number;
  onApply: (style: NodeStyle, withDescendants: boolean) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [withDescendants, setWithDescendants] = useState(false);
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [onClose]);
  const set = (patch: Partial<NodeStyle>) => onApply({ ...style, ...patch }, withDescendants);
  return (
    <div
      ref={ref}
      className="mm-palette"
      style={{ left, top }}
      role="dialog"
      aria-label="노드 색/스타일"
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="mm-palette-label">색</div>
      <div className="mm-palette-colors">
        <button
          className={`mm-swatch none${!style.bg ? ' on' : ''}`}
          title="색 없음"
          aria-label="색 없음"
          onClick={() => set({ bg: undefined })}
        />
        {NODE_COLORS.map(([color, name]) => (
          <button
            key={color}
            className={`mm-swatch${style.bg === color ? ' on' : ''}`}
            style={{ background: color }}
            title={name}
            aria-label={name}
            onClick={() => set({ bg: color })}
          />
        ))}
      </div>
      <div className="mm-palette-label">모양</div>
      <div className="mm-palette-row">
        {NODE_SHAPES.map(([shape, name]) => (
          <button
            key={shape}
            className={`mm-chip shape-${shape}${style.shape === shape ? ' on' : ''}`}
            onClick={() => set({ shape: style.shape === shape ? undefined : shape })}
            aria-pressed={style.shape === shape}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="mm-palette-row">
        <button
          className={`mm-chip${style.bold ? ' on' : ''}`}
          onClick={() => set({ bold: !style.bold })}
          aria-pressed={!!style.bold}
        >
          <b>굵게</b>
        </button>
        <button className="mm-chip" onClick={() => onApply({}, withDescendants)}>
          초기화
        </button>
      </div>
      {hasChildren && (
        <label className="mm-palette-check">
          <input type="checkbox" checked={withDescendants} onChange={(e) => setWithDescendants(e.target.checked)} />
          하위 노드에도 적용
        </label>
      )}
    </div>
  );
}
