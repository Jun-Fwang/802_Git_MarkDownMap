import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import MindMap, { type MindMapNodeInstance } from 'simple-mind-map';
import { renderMarkdown } from '../../core/markdown/render';
import { buildOutline, hasPreview, sliceRange, type OutlineNode } from '../../core/outline/outline';
import { Icon } from '../Icon';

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

interface MindMapData {
  data: { text: string; uid: string; hasPreview: boolean };
  children: MindMapData[];
}

const toMindMapData = (node: OutlineNode): MindMapData => ({
  data: { text: node.title || '(빈 항목)', uid: node.id, hasPreview: hasPreview(node) },
  children: node.children.map(toMindMapData),
});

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

/**
 * MindMap mode (read-only for now): the document's headings and lists as a mind
 * map. The 📄 button on a node opens a card with that section rendered (PRD M-8).
 * Mounted only while visible: the library cannot lay out inside a hidden element.
 */
export function MindMapView({ text, fileName }: { text: string; fileName: string }) {
  const outline = useMemo(() => buildOutline(text, fileName), [text, fileName]);
  const nodesById = useMemo(() => indexById(outline), [outline]);

  const canvasRef = useRef<HTMLDivElement>(null);
  const mapElRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MindMap | null>(null);
  const [layout, setLayout] = useState<Layout>(readLayout);
  const [cards, setCards] = useState<Card[]>([]);

  // Screen position (relative to the canvas) just right of a node.
  const anchorOf = useCallback((id: string) => {
    const node = mapRef.current?.renderer.findNodeByUid(id);
    const box = canvasRef.current?.getBoundingClientRect();
    if (!node || !box) return null;
    const rect = node.group.node.getBoundingClientRect();
    // Keep the card inside the canvas (PRD D-8); it may then overlap its node's right side.
    const left = Math.min(rect.right - box.left + 8, box.width - CARD_WIDTH - 8);
    const top = Math.min(rect.top - box.top, box.height - CARD_MAX_HEIGHT - 8);
    return { left: Math.max(8, left), top: Math.max(8, top) };
  }, []);

  const toggleCard = useCallback(
    (id: string) =>
      setCards((prev) => {
        if (prev.some((c) => c.id === id)) return prev.filter((c) => c.id !== id);
        const pos = anchorOf(id);
        return pos ? [...prev, { id, ...pos }] : prev;
      }),
    [anchorOf],
  );

  const initialData = useRef(toMindMapData(outline));
  const initialLayout = useRef(layout);

  useEffect(() => {
    let map: MindMap | null = null;
    const onResize = () => map?.resize();
    const followView = () =>
      setCards((prev) =>
        prev.flatMap((c) => {
          const pos = anchorOf(c.id);
          return pos ? [{ id: c.id, ...pos }] : [];
        }),
      );
    // Created on the next tick: destroying an instance during its first async
    // render throws inside the library (Phase 0 finding), e.g. under StrictMode.
    const timer = setTimeout(() => {
      map = new MindMap({
        el: mapElRef.current!,
        data: initialData.current,
        layout: initialLayout.current,
        readonly: true,
        themeConfig: mindMapTheme(),
        isUseCustomNodeContent: true,
        customCreateNodeContent: (node: MindMapNodeInstance) => createNodeContent(node, toggleCard),
      });
      map.on('view_data_change', followView);
      map.on('node_tree_render_end', followView);
      mapRef.current = map;
      window.addEventListener('resize', onResize);
    }, 0);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', onResize);
      map?.destroy();
      mapRef.current = null;
    };
  }, [anchorOf, toggleCard]);

  // The document changed while this view is open: redraw and drop cards of nodes that no longer exist.
  const firstOutline = useRef(true);
  useEffect(() => {
    if (firstOutline.current) {
      firstOutline.current = false;
      return;
    }
    mapRef.current?.setData(toMindMapData(outline));
  }, [outline]);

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
    <div className="mindmap" ref={canvasRef}>
      {/* The library owns this element (destroy() clears its innerHTML); React content lives beside it. */}
      <div className="mindmap-canvas" ref={mapElRef} />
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
      </div>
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
            <div
              className="markdown-body"
              dangerouslySetInnerHTML={{ __html: renderMarkdown(sliceRange(text, node.sectionRange)) }}
            />
          </div>
        );
      })}
    </div>
  );
}

function createNodeContent(node: MindMapNodeInstance, onPreview: (id: string) => void): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'mm-node' + ((node as unknown as { isRoot: boolean }).isRoot ? ' root' : '');
  const label = document.createElement('span');
  label.textContent = String(node.getData('text'));
  wrap.appendChild(label);
  if (node.getData('hasPreview')) {
    const btn = document.createElement('button');
    btn.className = 'mm-node-btn';
    btn.textContent = '📄';
    btn.title = '하위 내용 미리보기';
    // Keep the library from treating the press as a node drag/select.
    btn.addEventListener('mousedown', (e) => e.stopPropagation());
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      onPreview(String(node.getData('uid')));
    });
    wrap.appendChild(btn);
  }
  return wrap;
}

/** Library theme matching the app's light/dark palette (node text colors come from CSS). */
function mindMapTheme() {
  const dark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  const line = dark ? '#5b6370' : '#b8c0cc';
  const accent = dark ? '#6ea8ff' : '#2f6feb';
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
