import { useContext, useEffect, useId, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { Crepe } from '@milkdown/crepe';
import { editorViewCtx, editorViewOptionsCtx, remarkStringifyOptionsCtx } from '@milkdown/kit/core';
import { NodeSelection, Selection, TextSelection, type Transaction } from '@milkdown/kit/prose/state';
import type { EditorView } from '@milkdown/kit/prose/view';
import { imageSchema } from '@milkdown/kit/preset/commonmark';
import { $prose, $view } from '@milkdown/kit/utils';
import '@milkdown/crepe/theme/common/style.css';
import { attentionHandlers } from '../../core/markdown/attention';
import { detectStyle } from '../../core/markdown/blocks';
import { isRemoteSrc } from '../../core/markdown/images';
import type { TextColor } from '../../core/markdown/textColor';
import { ColorPick } from '../ColorPick';
import { COLOR_KEYS, colorPickPlace, isColorChordKey, isModifierKey } from '../colorKeys';
import { ImageBaseContext, localImageUrl, type ImageBase } from '../localImages';
import { formatMenuPlugin } from './formatMenu';
import { colorPlugins, colorSelection, insertLineBreak, pasteCellsInTable } from './milkdownColor';

export interface BlockEditorHandle {
  /** Ends editing now and reports the result (no-op if already reported). */
  commit(): void;
  /** Ends editing without reporting anything (the parent saves the content itself). */
  cancel(): void;
}

interface BlockEditorProps {
  /** Markdown source of the block being edited. */
  source: string;
  /**
   * Point that was clicked to start editing, relative to the top-left of what was clicked
   * (where this editor now is): the caret goes there (end of the block if absent).
   */
  caret?: { x: number; y: number };
  /** Height of what was clicked: kept until the editor is ready, so the page does not jump. */
  holdHeight?: number;
  /**
   * The Preview's html of what was clicked: shown in its place until the editor is ready,
   * so the page does not go blank (or move) while the editor starts.
   */
  placeholder?: string;
  /** Called exactly once when editing ends: what the editor produced at the start and at the end. */
  onCommit: (initial: string, final: string) => void;
  /** The user asked to stop editing (Esc, click outside). */
  onRequestClose: () => void;
  /**
   * "/ " menu → 콜아웃 (PRD P-14): ends editing; what the editor produced at the start, its
   * markdown now, and which top-level block the caret is in (that block becomes a callout).
   */
  onMakeCallout?: (initial: string, current: string, blockIndex: number) => void;
  handle: Ref<BlockEditorHandle>;
  /**
   * Column widths set in the Preview (P-18) of the source's top-level tables, in order
   * (null: none set): the editor shows them the same width.
   */
  tableWidths?: (number[] | null)[];
}

/**
 * WYSIWYG editor (Milkdown Crepe) for one preview block (PRD P-2 ~ P-6):
 * `/` slash menu, markdown shortcuts while typing, floating format toolbar. As in table
 * cells: Ctrl+K → R / G / B text colour, Shift+Enter (or Ctrl+Enter) line break (P-19, P-22).
 */
export function BlockEditor({
  source,
  caret,
  holdHeight,
  placeholder,
  onCommit,
  onRequestClose,
  onMakeCallout,
  handle,
  tableWidths,
}: BlockEditorProps) {
  const scope = useId();
  const [ready, setReady] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const crepeRef = useRef<Crepe | null>(null);
  const initialRef = useRef<string | null>(null);
  const doneRef = useRef(false);
  const onCommitRef = useRef(onCommit);
  const onCloseRef = useRef(onRequestClose);
  const onCalloutRef = useRef(onMakeCallout);
  const imageBase = useContext(ImageBaseContext);
  /** The R / G / B buttons after Ctrl+K, while the next key picks the colour. */
  const [colorPick, setColorPick] = useState<{ x: number; y: number } | null>(null);
  const colorChord = useRef(false);
  useEffect(() => {
    onCommitRef.current = onCommit;
    onCloseRef.current = onRequestClose;
    onCalloutRef.current = onMakeCallout;
  }, [onCommit, onRequestClose, onMakeCallout]);

  const commit = () => {
    if (doneRef.current || initialRef.current === null || !crepeRef.current) return;
    doneRef.current = true;
    onCommitRef.current(initialRef.current, crepeRef.current.getMarkdown());
  };
  const commitRef = useRef(commit);
  useEffect(() => {
    commitRef.current = commit;
  });
  useImperativeHandle(
    handle,
    () => ({
      commit: () => commitRef.current(),
      cancel: () => {
        doneRef.current = true;
      },
    }),
    [],
  );

  useEffect(() => {
    let crepe: Crepe | null = null;
    let alive = true;
    // Created on the next tick: React StrictMode (dev) mounts, unmounts and mounts again
    // right away, and Crepe's destroy() is async, so creating at once left two editors in
    // the block for a moment. A cancelled timer means the first mount never builds one.
    const timer = setTimeout(() => {
      crepe = new Crepe({
        root: rootRef.current,
        defaultValue: source,
        features: {
          // Image upload would put local blob: URLs into the file; math is not rendered by the preview.
          [Crepe.Feature.ImageBlock]: false,
          [Crepe.Feature.Latex]: false,
        },
        featureConfigs: CREPE_KOREAN,
      });
      // Keep the document's own bullet/emphasis characters when this block is re-serialized,
      // and write bold and italics so that they read back as such (M206 44번).
      crepe.editor.config((ctx) => {
        ctx.update(remarkStringifyOptionsCtx, (prev) => ({
          ...prev,
          ...detectStyle(source),
          handlers: { ...prev.handlers, ...attentionHandlers },
        }));
        // A click in a table cell: Crepe selects the cell's whole text a frame later, from the
        // state of the click. Dropped, so the caret stays where the cell was clicked, as in the
        // Preview (else typing replaces the cell; typed text or Esc in between also made it a
        // change to an old document, which throws).
        ctx.update(editorViewOptionsCtx, (prev) => ({
          ...prev,
          dispatchTransaction(this: EditorView, tr: Transaction) {
            if (tr.before !== this.state.doc || selectsWholeCell(tr)) return;
            if (prev.dispatchTransaction) prev.dispatchTransaction.call(this, tr);
            else this.updateState(this.state.apply(tr));
          },
        }));
      });
      const calloutItem = {
        label: '콜아웃',
        apply: (view: EditorView) => {
          const md = crepeRef.current?.getMarkdown();
          const index = view.state.selection.$from.index(0);
          if (md !== undefined) onCalloutRef.current?.(initialRef.current ?? '', md, index);
        },
      };
      crepe.editor.use($prose(() => formatMenuPlugin(onCalloutRef.current ? [calloutItem] : [])));
      crepe.editor.use(localImageView(imageBase));
      crepe.editor.use(colorPlugins);
      crepeRef.current = crepe;
      const created = crepe;
      void created.create().then(() => {
        if (!alive) return;
        initialRef.current = created.getMarkdown();
        // Caret where the block was clicked (the editor looks like the preview, so the
        // point lands on the same text), else at the end; typing works right away.
        // Placed two frames later: Crepe's list items put back the selection they saw when
        // they were drawn (the start) on the next frame, which would undo it.
        const place = () =>
          created.editor.action((ctx) => {
            if (!alive) return;
            const view = ctx.get(editorViewCtx);
            const root = rootRef.current;
            const box = root?.getBoundingClientRect();
            const hit = caret && box ? view.posAtCoords({ left: box.left + caret.x, top: box.top + caret.y }) : null;
            const selection = hit
              ? TextSelection.near(view.state.doc.resolve(hit.pos))
              : Selection.atEnd(view.state.doc);
            // The click left a browser selection in the preview it replaced; the editor
            // would read it back on focus.
            window.getSelection()?.removeAllRanges();
            view.focus();
            view.dispatch(view.state.tr.setSelection(selection));
            // Caret placed: typing goes where the user clicked (tests wait for this).
            root?.style.removeProperty('min-height');
            root?.setAttribute('data-ready', '');
            setReady(true);
          });
        requestAnimationFrame(() => requestAnimationFrame(place));
      });
    }, 0);
    return () => {
      alive = false;
      clearTimeout(timer);
      if (!crepe) return; // never built: nothing to keep or destroy
      commitRef.current(); // switching mode/file while editing keeps the change
      void crepe.destroy();
      crepeRef.current = null;
    };
    // The block source is read once; the parent remounts this component for another block.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const editorView = (): EditorView | null => {
    const crepe = crepeRef.current;
    if (!crepe || initialRef.current === null) return null;
    return crepe.editor.action((ctx) => ctx.get(editorViewCtx));
  };
  const closeColorPick = () => {
    colorChord.current = false;
    setColorPick(null);
  };
  const pickColor = (color: TextColor | null) => {
    closeColorPick();
    const view = editorView();
    if (view) colorSelection(view, color);
  };
  const pickColorRef = useRef(pickColor);
  useEffect(() => {
    pickColorRef.current = pickColor;
  });

  // Esc finishes editing; so does a click anywhere outside the editor and its menus.
  // Taken before the editor sees the key: Ctrl+K and the colour key after it, Ctrl+Enter.
  useEffect(() => {
    const root = rootRef.current!;
    const onKey = (e: KeyboardEvent) => {
      if (colorChord.current && !isModifierKey(e)) {
        // The key after Ctrl+K: R / G / B colour the selection, X / 0 take its colour away.
        colorChord.current = false;
        setColorPick(null);
        if (e.code in COLOR_KEYS || e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          if (e.code in COLOR_KEYS) pickColorRef.current(COLOR_KEYS[e.code]);
          return;
        }
      }
      if (isColorChordKey(e)) {
        const view = editorView();
        if (!view) return;
        e.preventDefault();
        e.stopPropagation();
        const { from, to } = view.state.selection;
        const start = view.coordsAtPos(from);
        const end = view.coordsAtPos(to);
        colorChord.current = true;
        setColorPick(colorPickPlace({ top: Math.min(start.top, end.top), right: end.right, bottom: end.bottom }));
        return;
      }
      if (e.isComposing || e.keyCode === 229) return;
      // Shift+Enter (as in table cells) or Ctrl+Enter: a line break; `<br>` in a table cell.
      const mod = e.ctrlKey || e.metaKey;
      if (e.key === 'Enter' && mod !== e.shiftKey && !e.altKey) {
        const view = editorView();
        if (view && insertLineBreak(view)) {
          e.preventDefault();
          e.stopPropagation();
        }
      }
    };
    // After the editor: its menus take Esc first (closing the menu, not the editor).
    const onKeyAfter = (e: KeyboardEvent) => {
      // Esc while a Korean syllable is being composed only cancels the composition (IME).
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (target?.closest('.color-pick')) return;
      if (colorChord.current) closeColorPick();
      if (!target || root.contains(target)) return;
      // Crepe's slash menu, toolbar and tooltips may be placed outside the root.
      if (target.closest('[class*="milkdown"]')) return;
      onCloseRef.current();
    };
    // Before the editor's own paste, which would split a table around pasted cells (P-23).
    const onPaste = (e: ClipboardEvent) => {
      const view = editorView();
      if (view && pasteCellsInTable(view, e.clipboardData?.getData('text/plain') ?? '')) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    root.addEventListener('keydown', onKey, true);
    root.addEventListener('keydown', onKeyAfter);
    root.addEventListener('paste', onPaste, true);
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      root.removeEventListener('keydown', onKey, true);
      root.removeEventListener('keydown', onKeyAfter);
      root.removeEventListener('paste', onPaste, true);
      document.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, []);

  return (
    <>
      {placeholder !== undefined && !ready && (
        <div className="block-editor-placeholder" aria-hidden inert dangerouslySetInnerHTML={{ __html: placeholder }} />
      )}
      <div
        className={placeholder !== undefined && !ready ? 'block-editor starting' : 'block-editor'}
        data-editor-id={scope}
        ref={rootRef}
        style={holdHeight ? { minHeight: holdHeight } : undefined}
      />
      {tableWidths?.some(Boolean) && <style>{tableWidthCss(scope, tableWidths)}</style>}
      {colorPick && <ColorPick x={colorPick.x} y={colorPick.y} onPick={pickColor} />}
    </>
  );
}

/** A change that only selects the paragraph of a table cell (Crepe's click in a cell). */
function selectsWholeCell(tr: Transaction): boolean {
  const sel = tr.selection;
  if (tr.docChanged || !tr.selectionSet || !(sel instanceof NodeSelection)) return false;
  const cell = sel.$from.parent.type.name;
  return sel.node.type.name === 'paragraph' && (cell === 'table_cell' || cell === 'table_header');
}

/**
 * Rules giving the editor's tables the Preview's column widths. A style sheet rather than
 * the table's own DOM, which the editor draws and may draw again.
 */
function tableWidthCss(scope: string, widths: (number[] | null)[]): string {
  return widths
    .flatMap((w, i) => {
      if (!w) return [];
      const table = `.block-editor[data-editor-id="${CSS.escape(scope)}"] .ProseMirror > :nth-child(${i + 1} of .milkdown-table-block) table.children`;
      const total = w.reduce((a, b) => a + b, 0);
      return [
        `${table} { table-layout: fixed; width: ${total}px; }`,
        ...w.map((px, c) => `${table} tr > :nth-child(${c + 1}) { width: ${px}px; }`),
      ];
    })
    .join('\n');
}

const CREPE_KOREAN = {
  [Crepe.Feature.Placeholder]: { text: "'/'를 입력하면 블록 종류를 바꿀 수 있습니다", mode: 'block' as const },
  [Crepe.Feature.BlockEdit]: {
    textGroup: {
      label: '텍스트',
      text: { label: '본문' },
      h1: { label: '제목 1' },
      h2: { label: '제목 2' },
      h3: { label: '제목 3' },
      h4: { label: '제목 4' },
      h5: { label: '제목 5' },
      h6: { label: '제목 6' },
      quote: { label: '인용' },
      divider: { label: '구분선' },
    },
    listGroup: {
      label: '목록',
      bulletList: { label: '글머리 목록' },
      orderedList: { label: '번호 목록' },
      taskList: { label: '체크리스트' },
    },
    advancedGroup: {
      label: '고급',
      image: null,
      codeBlock: { label: '코드 블록' },
      table: { label: '표' },
      math: null,
    },
  },
};

/**
 * Images in the editor show the file next to the markdown (PRD P-16). The editor's
 * document keeps `src` as written; only the shown <img> gets the loaded picture.
 */
function localImageView(base: ImageBase) {
  return $view(imageSchema.node, () => (node) => {
    const img = document.createElement('img');
    const src = String(node.attrs.src ?? '');
    img.alt = String(node.attrs.alt ?? '');
    if (node.attrs.title) img.title = String(node.attrs.title);
    if (isRemoteSrc(src)) img.src = src;
    else
      void localImageUrl(src, false, base).then((url) => {
        if (url) img.src = url;
        else img.classList.add('image-missing');
      });
    return { dom: img, ignoreMutation: () => true };
  });
}
