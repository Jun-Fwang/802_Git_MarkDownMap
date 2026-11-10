import { useCallback, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { blockEdit, renderBlocks, type RenderedBlock } from '../../core/markdown/blocks';
import {
  buildCallout,
  calloutColor,
  calloutIcon,
  parseCalloutSource,
  setCalloutColor,
  unwrapCallout,
  wrapInCallout,
  type CalloutColor,
} from '../../core/markdown/callout';
import type { FoldState } from '../../core/outline/fold';
import type { Range } from '../../core/outline/outline';
import type { TextEdit } from '../../core/treeOps/treeOps';
import { openExternal } from '../platform';
import { BlockEditor, type BlockEditorHandle } from './BlockEditor';
import { BlockMenu, type BlockMenuState } from './BlockMenu';
import { selectionMarkdown } from './copyMarkdown';

export interface EditFlushHandle {
  /** Finishes an in-progress block edit synchronously (before save / file switch / close). */
  flush(): void;
}

interface BlockListProps {
  /** The whole document; offsets in edits are always document offsets. */
  text: string;
  /** Show only the blocks inside this source range (a mind-map card); whole document if omitted. */
  range?: Range;
  onEdit: (edit: TextEdit) => void;
  handle: Ref<EditFlushHandle>;
  /** Offer "add a block at the end" (whole-document preview only). */
  appendable?: boolean;
  /** Headings can be folded (whole-document preview only, PRD P-13). */
  fold?: FoldState;
  onToggleFold?: (key: string) => void;
}

/** Puts the fold button inside a heading's element (the block's html is a single `<hN>`). */
function withFoldButton(html: string, folded: boolean, title: string) {
  const label = folded ? `${title} 펼치기` : `${title} 접기`;
  const button = `<button type="button" class="fold-toggle" aria-expanded="${!folded}" aria-label="${escapeAttr(label)}" title="${folded ? '펼치기' : '접기'}"></button>`;
  return html.replace(/^<h[1-6][^>]*>/, (open) => open + button);
}

/** Puts the callout's 🎨 button inside its box (the block's html is a single callout `<div>`). */
function withColorButton(html: string) {
  const button = '<button type="button" class="callout-color-btn" aria-label="콜아웃 배경색" title="배경색"></button>';
  return html.replace(/^<div class="callout"[^>]*>/, (open) => open + button);
}

const isCalloutHtml = (html: string) => html.startsWith('<div class="callout"');

const escapeAttr = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Rendered markdown blocks; click one to edit just that block where it was clicked (PRD P-2).
 * The rest of the file is never re-serialized, so untouched text stays exactly
 * as written (P-9). Used by the Preview mode and the mind-map cards (M-9).
 */
export function BlockList({ text, range, onEdit, handle, appendable = false, fold, onToggleFold }: BlockListProps) {
  const allBlocks = useMemo(() => renderBlocks(text), [text]);
  const blocks = useMemo(
    () =>
      allBlocks.filter(
        (b) => (!range || (b.from >= range[0] && b.to <= range[1])) && !(b.from >= 0 && fold?.hidden.has(b.from)),
      ),
    [allBlocks, range, fold],
  );
  /** Block being edited; `caret`: the screen point that was clicked (the caret goes there). */
  const [editing, setEditing] = useState<{ from: number; to: number; caret?: { x: number; y: number } } | null>(null);
  const editorRef = useRef<BlockEditorHandle>(null);
  const articleRef = useRef<HTMLElement>(null);
  /** Where a left-button press started, on which block (source start, screen top), in which text. */
  const pressed = useRef<{ x: number; y: number; from: number; top: number; base: string } | null>(null);
  /** The last edit made here and the text it applied to. */
  const lastEdit = useRef<{ base: string; edit: TextEdit } | null>(null);

  useImperativeHandle(handle, () => ({
    flush: () => {
      editorRef.current?.commit();
      setEditing(null);
    },
  }));

  const commit = (from: number, to: number) => (initial: string, final: string) => {
    const edit = blockEdit(text, from, to, initial, final);
    if (!edit) return;
    lastEdit.current = { base: text, edit };
    onEdit(edit);
  };
  /**
   * A block's source while editing, and how the edited content goes back: a callout
   * is edited without its `> ` prefixes and marker (PRD P-14), which are put back.
   */
  const editSource = (block: RenderedBlock) => {
    const source = text.slice(block.from, block.to);
    const callout = parseCalloutSource(source);
    return { source: callout ? callout.inner : source, callout };
  };
  const saveEdit = (block: RenderedBlock, initial: string, final: string) => {
    const callout = parseCalloutSource(text.slice(block.from, block.to));
    if (!callout) return commit(block.from, block.to)(initial, final);
    commit(block.from, block.to)(buildCallout(callout, initial), final.trim() ? buildCallout(callout, final) : '');
  };

  const appendCommit = (initial: string, final: string) => {
    const edit = blockEdit(text, text.length, text.length, initial, final);
    if (!edit || !edit.insert) return;
    // Separate the new block from the existing text by one blank line.
    const sep = !text.trim() ? '' : text.endsWith('\n\n') ? '' : text.endsWith('\n') ? '\n' : '\n\n';
    onEdit({ from: text.length, to: text.length, insert: sep + edit.insert + '\n' });
  };

  // Links open in the system browser; never navigate the app window.
  const onClick = (e: React.MouseEvent) => {
    const colorButton = (e.target as Element).closest<HTMLElement>('.callout-color-btn');
    if (colorButton) {
      const el = colorButton.closest<HTMLElement>('[data-from]');
      const block = blocks.find((b) => b.from === Number(el?.dataset.from));
      const r = colorButton.getBoundingClientRect();
      if (block) openMenu(r.left, r.bottom + 4, [], block);
      return;
    }
    const toggle = (e.target as Element).closest<HTMLElement>('.fold-toggle');
    if (toggle) {
      const from = Number(toggle.closest<HTMLElement>('[data-from]')?.dataset.from);
      const heading = fold?.headings.get(from);
      if (heading) onToggleFold?.(heading.key);
      return;
    }
    const link = (e.target as Element).closest('a[href]');
    if (!link) return;
    e.preventDefault();
    const href = link.getAttribute('href')!;
    if (/^https?:\/\//i.test(href)) void openExternal(href);
  };

  // A click (press and release in place) on a block edits it, with the caret where it
  // was clicked (UPDATE_NEEDS round 3, item 2). The block is the one pressed: the press
  // closes an open editor first, which may change the text and move the blocks below it.
  const onMouseDown = (e: React.MouseEvent) => {
    pressed.current = null;
    const target = e.target as Element;
    if (e.button !== 0 || target.closest('a[href], .preview-block.editing, input, button')) return;
    const el = target.closest<HTMLElement>('[data-block]');
    if (el?.dataset.from === undefined) return;
    const top = el.getBoundingClientRect().top;
    pressed.current = { x: e.clientX, y: e.clientY, from: Number(el.dataset.from), top, base: text };
  };
  const onMouseUp = (e: React.MouseEvent) => {
    const start = pressed.current;
    pressed.current = null;
    if (!start || e.button !== 0 || e.detail > 1) return;
    // Dragging selects text (to copy it) instead.
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4) return;
    // The press closed an editor whose edit changed the text: the block may have moved.
    let from = start.from;
    const last = lastEdit.current;
    if (start.base !== text && last?.base === start.base && from >= last.edit.to) {
      from += last.edit.insert.length - (last.edit.to - last.edit.from);
    }
    const block = blocks.find((b) => b.from === from);
    if (!block) return;
    const el = articleRef.current?.querySelector<HTMLElement>(`[data-block][data-from="${block.from}"]`);
    const moved = el ? el.getBoundingClientRect().top - start.top : 0;
    setEditing({ from: block.from, to: block.to, caret: { x: start.x, y: start.y + moved } });
  };

  // Callouts: right-click menu and the 🎨 button (PRD P-14).
  const [menu, setMenu] = useState<(BlockMenuState & { range: [number, number]; target?: RenderedBlock }) | null>(
    null,
  );
  const closeMenu = useCallback(() => setMenu(null), []);
  const openMenu = (x: number, y: number, selected: RenderedBlock[], target?: RenderedBlock) => {
    const group = selected.length > 1 ? selected : target ? [target] : [];
    const callout = target ? parseCalloutSource(text.slice(target.from, target.to)) : null;
    setMenu({
      x,
      y,
      wrapCount: selected.length,
      single: !!target && !callout,
      callout: !!callout,
      color: callout ? calloutColor(callout.type, callout.color) : undefined,
      range: group.length ? [group[0].from, group[group.length - 1].to] : [0, 0],
      target,
    });
  };
  /** Editable blocks touched by the text selection, in document order. */
  const selectedBlocks = () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount || !articleRef.current) return [];
    const range = sel.getRangeAt(0);
    if (!articleRef.current.contains(range.commonAncestorContainer)) return [];
    const froms = [...articleRef.current.querySelectorAll<HTMLElement>('[data-block][data-from]')]
      .filter((el) => range.intersectsNode(el))
      .map((el) => Number(el.dataset.from));
    return blocks.filter((b) => froms.includes(b.from));
  };
  const onContextMenu = (e: React.MouseEvent) => {
    if (editing || (e.target as Element).closest('a[href], .preview-block.editing')) return;
    const el = (e.target as Element).closest<HTMLElement>('[data-block][data-from]');
    const target = el ? blocks.find((b) => b.from === Number(el.dataset.from)) : undefined;
    const selected = selectedBlocks();
    if (!target && selected.length < 2) return;
    e.preventDefault();
    openMenu(e.clientX, e.clientY, selected, target);
  };
  const replace = (from: number, to: number, insert: string | null) => {
    if (insert === null || insert === text.slice(from, to)) return;
    onEdit({ from, to, insert });
  };
  const wrap = () => {
    if (!menu) return;
    const [from, to] = menu.range;
    replace(from, to, wrapInCallout(text.slice(from, to)));
  };
  const recolor = (color: CalloutColor) => {
    const t = menu?.target;
    if (t) replace(t.from, t.to, setCalloutColor(text.slice(t.from, t.to), color));
  };
  const unwrap = () => {
    const t = menu?.target;
    if (t) replace(t.from, t.to, unwrapCallout(text.slice(t.from, t.to)));
  };
  /** "/ " → 콜아웃 in a block being edited: the whole block becomes a callout. */
  const makeCallout = (save: (initial: string, final: string) => void, markdown: string) => {
    editorRef.current?.cancel();
    setEditing(null);
    if (markdown.trim()) save('', wrapInCallout(markdown.replace(/\s+$/, '')));
  };

  // Copying rendered text puts its markdown on the clipboard (UPDATE_NEEDS round 3, item 6).
  const onCopy = (e: React.ClipboardEvent) => {
    const md = articleRef.current && selectionMarkdown(articleRef.current, text, blocks);
    if (md === null || md === undefined) return;
    e.preventDefault();
    e.clipboardData.setData('text/plain', md);
  };

  const appending = editing !== null && editing.from === text.length && blocks.every((b) => b.from !== text.length);

  return (
    <>
      <article
        className="markdown-body"
        ref={articleRef}
        onClick={onClick}
        onMouseDown={onMouseDown}
        onMouseUp={onMouseUp}
        onCopy={onCopy}
        onContextMenu={onContextMenu}
      >
        {blocks.length === 0 && !editing && (
          <p
            className="preview-empty"
            onClick={appendable ? () => setEditing({ from: text.length, to: text.length }) : undefined}
          >
            {appendable ? '빈 문서입니다. 클릭해서 쓰기 시작하세요.' : '(내용 없음)'}
          </p>
        )}
        {blocks.map((block, i) => {
          if (editing !== null && editing.from === block.from && block.from >= 0) {
            const { source, callout } = editSource(block);
            return (
              <div
                key={`edit-${block.from}`}
                data-block
                data-from={block.from}
                className={`preview-block editing${callout ? ' callout-editing' : ''}`}
                data-color={callout ? calloutColor(callout.type, callout.color) : undefined}
                data-icon={callout ? calloutIcon(callout.type) : undefined}
              >
                <BlockEditor
                  source={source}
                  caret={editing.caret}
                  onCommit={(initial, final) => saveEdit(block, initial, final)}
                  onRequestClose={() => setEditing(null)}
                  onMakeCallout={(md) => makeCallout((i, f) => saveEdit(block, i, f), md)}
                  handle={editorRef}
                />
              </div>
            );
          }
          const editable = block.from >= 0;
          const heading = editable ? fold?.headings.get(block.from) : undefined;
          const hiddenCount = heading ? fold?.hiddenCount.get(block.from) : undefined;
          const folded = hiddenCount !== undefined;
          let html = heading ? withFoldButton(block.html, folded, headingText(block.html)) : block.html;
          if (editable && isCalloutHtml(html)) html = withColorButton(html);
          return (
            <div
              key={`${i}-${block.from}`}
              data-block
              data-from={editable ? block.from : undefined}
              data-folded={folded ? hiddenCount : undefined}
              className={`preview-block${editable ? ' editable' : ''}${heading ? ' foldable' : ''}`}
              title={editable ? '클릭해서 편집' : undefined}
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        })}
        {appending && (
          <div data-block className="preview-block editing">
            <BlockEditor
              source=""
              onCommit={appendCommit}
              onRequestClose={() => setEditing(null)}
              onMakeCallout={(md) => makeCallout(appendCommit, md)}
              handle={editorRef}
            />
          </div>
        )}
      </article>
      {menu && <BlockMenu menu={menu} onWrap={wrap} onColor={recolor} onUnwrap={unwrap} onClose={closeMenu} />}
      {appendable && blocks.length > 0 && !editing && (
        <button className="preview-append" onClick={() => setEditing({ from: text.length, to: text.length })}>
          + 끝에 블록 추가
        </button>
      )}
    </>
  );
}

/** Plain text of a heading's html (for the fold button's label). */
function headingText(html: string) {
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
}
