import { useCallback, useEffect, useRef, useState } from 'react';
import MindMap, { type MindMapNodeInstance } from 'simple-mind-map';
import Drag from 'simple-mind-map/src/plugins/Drag.js';
import { renderMarkdown } from '../renderMarkdown';
import {
  dropTargetFromDrag,
  findNode,
  moveNode,
  sampleTree,
  subtreeMarkdown,
  toMindMapData,
  type SpikeNode,
} from './spikeTree';

// (aliased: the hooks lint rule treats any use* call as a React hook)
const registerPlugin = MindMap.usePlugin.bind(MindMap);
registerPlugin(Drag);

const LAYOUTS = [
  ['mindMap', '마인드맵'],
  ['logicalStructure', '논리 구조'],
  ['organizationStructure', '조직도'],
  ['catalogOrganization', '목록'],
  ['timeline', '타임라인'],
  ['fishbone', '피시본'],
] as const;

interface Card {
  id: string;
  left: number;
  top: number;
}

/**
 * Spike goals (PLAN Phase 0):
 *  1. Node with a custom 📄 button rendered inside the library's node.
 *  2. Intercept drag-drop (beforeDragEnd → cancel), apply the move to OUR
 *     model, and re-render from it.
 *  3. Switch between XMind-like layouts.
 *  4. A preview card anchored to a node that follows pan / zoom.
 */
export function MindMapSpike() {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapElRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MindMap | null>(null);
  const treeRef = useRef<SpikeNode>(sampleTree);
  const [tree, setTree] = useState<SpikeNode>(sampleTree);
  const [layout, setLayout] = useState<string>('mindMap');
  const [cards, setCards] = useState<Card[]>([]);
  const [log, setLog] = useState<string[]>([]);

  const addLog = useCallback((line: string) => setLog((prev) => [line, ...prev].slice(0, 12)), []);

  // Position of a node's right edge relative to the container.
  const anchorOf = useCallback((id: string): { left: number; top: number } | null => {
    const node = mapRef.current?.renderer.findNodeByUid(id);
    const box = containerRef.current?.getBoundingClientRect();
    if (!node || !box) return null;
    const rect = node.group.node.getBoundingClientRect();
    return { left: rect.right - box.left + 8, top: rect.top - box.top };
  }, []);

  const toggleCard = useCallback(
    (id: string) => {
      setCards((prev) => {
        if (prev.some((c) => c.id === id)) return prev.filter((c) => c.id !== id);
        const pos = anchorOf(id);
        return pos ? [...prev, { id, ...pos }] : prev;
      });
    },
    [anchorOf],
  );

  useEffect(() => {
    let map: MindMap | null = null;
    const onResize = () => map?.resize();
    // Created on the next tick: React StrictMode mounts → unmounts → re-mounts
    // synchronously, and destroying an instance while its first async render is
    // still running throws inside the library (el is nulled by destroy()).
    const timer = setTimeout(() => {
      map = createMap(mapElRef.current!);
      mapRef.current = map;
      window.addEventListener('resize', onResize);
    }, 0);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', onResize);
      map?.destroy();
      mapRef.current = null;
    };

    function createMap(el: HTMLElement): MindMap {
      const map = new MindMap({
        el,
        data: toMindMapData(treeRef.current),
        layout: 'mindMap',
        isUseCustomNodeContent: true,
        customCreateNodeContent: (node: MindMapNodeInstance) => {
          const wrap = document.createElement('div');
          wrap.className = 'spike-node';
          const label = document.createElement('span');
          label.textContent = String(node.getData('text'));
          wrap.appendChild(label);
          if (node.getData('hasPreview')) {
            const btn = document.createElement('button');
            btn.className = 'spike-node-btn';
            btn.textContent = '📄';
            btn.title = '하위 내용 미리보기';
            // Keep the library from treating a button press as a node drag/select.
            btn.addEventListener('mousedown', (e) => e.stopPropagation());
            btn.addEventListener('click', (e) => {
              e.stopPropagation();
              toggleCard(String(node.getData('uid')));
            });
            wrap.appendChild(btn);
          }
          return wrap;
        },
        beforeDragEnd: ({ overlapNodeUid, prevNodeUid, nextNodeUid, beingDragNodeList }) => {
          const dragId = String(beingDragNodeList[0]?.getData('uid'));
          const target = dropTargetFromDrag({ overlapNodeUid, prevNodeUid, nextNodeUid });
          if (target) {
            const next = moveNode(treeRef.current, dragId, target);
            addLog(
              next === treeRef.current
                ? `거부: ${dragId} → ${target.kind} ${target.targetId}`
                : `이동: ${dragId} → ${target.kind} ${target.targetId}`,
            );
            if (next !== treeRef.current) {
              treeRef.current = next;
              setTree(next);
              // Re-render after the library finishes its drag cleanup.
              setTimeout(() => {
                if (mapRef.current === map) map.setData(toMindMapData(next));
              }, 0);
            }
          }
          return true; // always cancel the library's own move: our model is the source of truth
        },
      });

      const followView = () =>
        setCards((prev) =>
          prev.flatMap((c) => {
            const pos = anchorOf(c.id);
            return pos ? [{ id: c.id, ...pos }] : [];
          }),
        );
      map.on('view_data_change', followView);
      map.on('node_tree_render_end', followView);
      return map;
    }
  }, [addLog, anchorOf, toggleCard]);

  const changeLayout = (value: string) => {
    setLayout(value);
    mapRef.current?.setLayout(value);
  };

  return (
    <div className="spike">
      <div className="spike-toolbar">
        <label>
          레이아웃{' '}
          <select value={layout} onChange={(e) => changeLayout(e.target.value)}>
            {LAYOUTS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button onClick={() => mapRef.current?.view.fit()}>전체 보기</button>
        <span className="spike-hint">노드를 끌어 옮기거나 📄 버튼을 눌러보세요.</span>
      </div>
      <div className="spike-body">
        <div className="spike-canvas" ref={containerRef}>
          {/* The library owns this element (destroy() clears its innerHTML), so React content lives beside it. */}
          <div className="spike-map" ref={mapElRef} />
          {cards.map((card) => {
            const node = findNode(tree, card.id);
            if (!node) return null;
            return (
              <div key={card.id} className="spike-card" style={{ left: card.left, top: card.top }}>
                <button className="spike-card-close" onClick={() => toggleCard(card.id)}>
                  ×
                </button>
                <div
                  className="markdown-body"
                  dangerouslySetInnerHTML={{ __html: renderMarkdown(subtreeMarkdown(node)) }}
                />
              </div>
            );
          })}
        </div>
        <aside className="spike-side">
          <h3>이벤트 로그</h3>
          <ul>
            {log.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
          <h3>모델 → 마크다운</h3>
          <pre>{subtreeMarkdown(tree)}</pre>
        </aside>
      </div>
    </div>
  );
}
