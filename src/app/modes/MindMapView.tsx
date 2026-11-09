import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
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
  type TextEdit,
  type TreeOpResult,
} from '../../core/treeOps/treeOps';
import { isTextInput } from '../dom';
import { Icon } from '../Icon';
import { BlockList, type EditFlushHandle } from './BlockList';
import type { MindMapViewState, PanelSize } from './mindMapViewState';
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
  '클릭: 선택 · 끌기: 옮기기 · 우클릭 드래그: 화면 이동 · 휠: 확대/축소 · Tab/Shift+Enter: 하위 주제 · Enter: 다음 주제 · F2/더블클릭: 이름 바꾸기 · Delete: 삭제 · 방향키: 이동 · Ctrl+Z: 실행 취소';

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
}

function toMindMapData(node: OutlineNode, ctx: DataContext): MindMapData {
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
    },
    children: node.children.map((c) => toMindMapData(c, ctx)),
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
  const latest = useRef({ text, outline, nodesById, keys, fileName, onEdit, onAnchorChange, getInitialAnchor, dark });
  useEffect(() => {
    latest.current = { text, outline, nodesById, keys, fileName, onEdit, onAnchorChange, getInitialAnchor, dark };
  });

  const canvasRef = useRef<HTMLDivElement>(null);
  const mapElRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MindMap | null>(null);
  const [layout, setLayout] = useState<Layout>(readLayout);
  const [cards, setCards] = useState<Card[]>([]);
  const [rename, setRename] = useState<Rename | null>(null);
  const [wheelLog, setWheelLog] = useState<string[] | null>(null);
  const wheelLogOn = useRef(false);
  const renameRef = useRef<RenameBoxHandle>(null);
  const cardHandles = useRef(new Map<string, EditFlushHandle>());
  const collapsed = useRef(viewState.collapsed);
  const panels = useRef(viewState.panels);
  const panelSizes = useRef(viewState.panelSizes);
  /** Mind-map data for the current document, collapsed nodes and preview panels. */
  const currentData = useCallback(() => {
    const { text, outline, keys } = latest.current;
    return toMindMapData(outline, {
      text,
      keys,
      collapsed: collapsed.current,
      panels: panels.current,
      panelSizes: panelSizes.current,
    });
  }, []);
  const selected = useRef<string | null>(null);
  /** Node to select (and maybe rename) after the next redraw. */
  const pending = useRef<{ id: string; rename: boolean } | null>(null);

  useImperativeHandle(handle, () => ({
    flush: () => {
      renameRef.current?.commit();
      cardHandles.current.forEach((h) => h.flush());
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
      pending.current = { id, rename: false };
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

  // ----- the library instance ------------------------------------------------------------

  const initialLayout = useRef(layout);
  useEffect(() => {
    let map: MindMap | null = null;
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
    const onRenderEnd = () => {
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
        selectNode(next.id, true);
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
        themeConfig: mindMapTheme(latest.current.dark),
        isUseCustomNodeContent: true,
        customCreateNodeContent: (node: MindMapNodeInstance) =>
          createNodeContent(node, {
            onPreview: toggleCard,
            onTogglePanel: (id) => togglePanelRef.current(id),
            onResizePanel: (id, size) => resizePanelRef.current(id, size),
          }),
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
        const n = id ? latest.current.nodesById.get(id) : undefined;
        if (n) latest.current.onAnchorChange(n.sectionRange[0]);
      });
      map.on('node_dblclick', (node) => startRename(String((node as MindMapNodeInstance).getData('uid'))));
      map.on('expand_btn_click', (node) => {
        // Read the new state after the library has toggled it.
        setTimeout(() => {
          const n = node as MindMapNodeInstance;
          const key = latest.current.keys.get(String(n.getData('uid')));
          if (key === undefined) return;
          if (n.getData('expand')) collapsed.current.delete(key);
          else collapsed.current.add(key);
          // Expanding a preview panel shows its children again as nodes.
          if (n.getData('expand') && panels.current.delete(key)) map?.setData(currentData());
        }, 0);
      });
      map.on('view_data_change', followView);
      map.on('node_tree_render_end', onRenderEnd);
      mapRef.current = map;
      window.addEventListener('resize', onResize);
      fixDropDetection(map);
    }, 0);
    return () => {
      clearTimeout(timer);
      unfixDropDetection();
      window.removeEventListener('resize', onResize);
      map?.destroy();
      mapRef.current = null;
    };
  }, [anchorOf, toggleCard, selectNode, startRename, apply, currentData]);

  // The document changed (an edit here, in a card, or undo): redraw from the new outline.
  const firstOutline = useRef(true);
  useEffect(() => {
    if (firstOutline.current) {
      firstOutline.current = false;
      return;
    }
    mapRef.current?.setData(currentData());
  }, [outline, keys, currentData]);

  // Theme switched while the map is open.
  const firstDark = useRef(true);
  useEffect(() => {
    if (firstDark.current) {
      firstDark.current = false;
      return;
    }
    mapRef.current?.updateConfig({ hoverRectColor: mindMapAccent(dark) });
    mapRef.current?.setThemeConfig(mindMapTheme(dark));
  }, [dark]);

  // ----- keyboard (XMind-style, PRD M-5) ----------------------------------------------------

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTextInput(e.target)) return;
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
        collapsed.current.delete(keys.get(id) ?? '');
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
    <div className="mindmap" ref={canvasRef} onContextMenu={(e) => e.preventDefault()}>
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
        <button className="icon-btn" onClick={() => mapRef.current?.view.fit()} title="전체 보기">
          <Icon name="fit" />
        </button>
        <span className="icon-btn mindmap-help" title={SHORTCUTS} aria-label={SHORTCUTS}>
          ?
        </span>
      </div>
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
}

// Limits for a resized preview panel (CSS pixels at 100% zoom).
const PANEL_MIN = { width: 220, height: 120 };
const PANEL_MAX = { width: 1600, height: 1400 };
const clamp = (v: number, min: number, max: number) => Math.round(Math.min(max, Math.max(min, v)));

/**
 * Corner handle that resizes a preview panel by dragging. The panel (and the
 * foreignObject holding it) follows the pointer live; on release the size is
 * handed to the view, which lays the map out again around the new size.
 * Double-click puts the panel back to its default size.
 */
function createPanelResizeHandle(panel: HTMLElement, uid: string, actions: NodeActions) {
  const handle = document.createElement('div');
  handle.className = 'mm-panel-resize';
  handle.title = '드래그해서 크기 조절 (더블클릭: 기본 크기)';
  handle.setAttribute('aria-label', '프리뷰 창 크기 조절');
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
    const size = { width: startW, height: startH };
    panel.classList.add('resizing');
    if (holder) holder.style.overflow = 'visible';
    const onMove = (ev: MouseEvent) => {
      size.width = clamp(startW + (ev.clientX - e.clientX) / scale, PANEL_MIN.width, PANEL_MAX.width);
      size.height = clamp(startH + (ev.clientY - e.clientY) / scale, PANEL_MIN.height, PANEL_MAX.height);
      applyPanelSize(panel, size);
      if (holder) {
        holder.setAttribute('width', String(Math.max(size.width, startW)));
        holder.setAttribute('height', String(Math.max(size.height, startH)));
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

function applyPanelSize(panel: HTMLElement, size: PanelSize) {
  panel.style.width = `${size.width}px`;
  panel.style.height = `${size.height}px`;
  panel.classList.add('sized');
}

/** A node shown as a preview panel: its title, a button back to a plain node, and the rendered section. */
function createPanelContent(node: MindMapNodeInstance, html: string, actions: NodeActions) {
  const { onTogglePanel } = actions;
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
  header.appendChild(nodeButton('⤺', '노드로 되돌리기 (하위 노드 다시 보기)', () => onTogglePanel(uid)));
  const body = document.createElement('div');
  body.className = 'markdown-body mm-panel-body';
  body.innerHTML = html; // rendered by remark-rehype without raw HTML (safe)
  // Inside the panel: scroll and select text instead of dragging the node or zooming the map.
  body.addEventListener('mousedown', (e) => e.stopPropagation());
  body.addEventListener('dblclick', (e) => e.stopPropagation());
  body.addEventListener('wheel', (e) => {
    // A pinch (Ctrl+wheel) still zooms the map; scrolling scrolls the panel when it can.
    if (!e.ctrlKey && !e.metaKey && body.scrollHeight > body.clientHeight) e.stopPropagation();
  });
  panel.append(header, body, createPanelResizeHandle(panel, uid, actions));
  return panel;
}

function createNodeContent(node: MindMapNodeInstance, actions: NodeActions): HTMLElement {
  const { onPreview, onTogglePanel } = actions;
  cacheNodeMeasurements(node);
  const panelHtml = node.getData('panelHtml');
  if (typeof panelHtml === 'string') return createPanelContent(node, panelHtml, actions);
  const isRoot = (node as unknown as { isRoot: boolean }).isRoot;
  const wrap = document.createElement('div');
  wrap.className = 'mm-node' + (isRoot ? ' root' : '');
  wrap.dataset.measureKey = `${isRoot ? 'r' : 'n'}|${node.getData('hasPreview') ? 1 : 0}|${String(node.getData('text'))}`;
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

const mindMapAccent = (dark: boolean) => (dark ? '#6ea8ff' : '#2f6feb');

/** Library theme matching the app's light/dark palette (node text colors come from CSS). */
function mindMapTheme(dark: boolean) {
  const line = dark ? '#5b6370' : '#b8c0cc';
  const accent = mindMapAccent(dark);
  return {
    backgroundColor: 'transparent',
    lineColor: line,
    lineWidth: 1.5,
    lineStyle: 'curve',
    paddingX: 12,
    paddingY: 6,
    root: { fillColor: accent, borderColor: accent, borderWidth: 0, borderRadius: 8 },
    second: {
      fillColor: dark ? '#26282c' : '#ffffff',
      borderColor: line,
      borderWidth: 1,
      borderRadius: 6,
      marginX: 80,
      marginY: 30,
    },
    node: { fillColor: 'transparent', borderColor: 'transparent', marginX: 40, marginY: 4 },
  };
}
