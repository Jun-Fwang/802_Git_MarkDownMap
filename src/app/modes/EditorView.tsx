import { useEffect, useImperativeHandle, useRef, useState, type CSSProperties, type RefObject, type Ref } from 'react';
import {
  Annotation,
  EditorSelection,
  EditorState,
  Transaction,
  type ChangeSet,
  type Extension,
} from '@codemirror/state';
import { EditorView as CMView, drawSelection, highlightActiveLine, keymap } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab, redo, undo } from '@codemirror/commands';
import type { TextEdit } from '../../core/treeOps/treeOps';
import { toggleBold } from '../../core/markdown/bold';
import { applyTextColor, type TextColor } from '../../core/markdown/textColor';
import { ColorPick } from '../ColorPick';
import { COLOR_KEYS, colorPickPlace, isColorChordKey, isModifierKey } from '../colorKeys';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { openSearchPanel, search, searchKeymap } from '@codemirror/search';
import { tags } from '@lezer/highlight';

/**
 * The document's single source of truth (PLAN §2.1). Every mode changes the
 * text through this handle, so there is one undo history for all modes (PRD C-5).
 */
export interface EditorHandle {
  getText(): string;
  /** Applies a change as one undo step. */
  applyEdit(edit: TextEdit): void;
  undo(): void;
  redo(): void;
  /** Opens the find / replace panel (Ctrl+F) and focuses it. */
  openSearch(): void;
  /** Start of the topmost visible line — where the user is looking. */
  getAnchor(): number;
  /** Scrolls so `offset` is at the top and puts the cursor there. */
  reveal(offset: number): void;
  /** Reports a delayed change now (see LARGE_DOC); call before another view reads the text. */
  flushChange(): void;
  /** Changes typed in a mirror of this editor: applied here as if typed here (one undo history). */
  applyChanges(changes: ChangeSet, userEvent?: string): void;
  /**
   * Another view of the same document (split view, PRD C-12): it gets every change made
   * here, and sends its own changes here, so there is still one text and one undo history.
   * Returns a function that detaches it.
   */
  attachMirror(view: CMView): () => void;
  /** The editor state now. */
  getState(): EditorState | null;
}

/** Marks a change copied between a document's editor and its mirror (so it is not copied back). */
const synced = Annotation.define<boolean>();

/**
 * Above this size, copying the whole text out of the editor on every keystroke
 * (a new 2 MB string at 1 MB of Korean text) costs more than the 16 ms typing
 * budget (PRD §6), so changes are reported after a short pause in typing.
 */
const LARGE_DOC = 200_000;
const LARGE_DOC_DELAY_MS = 150;

interface EditorViewProps {
  /** Initial text. Later changes to this prop are ignored — remount (key) to load another file. */
  initialText: string;
  onChange: (text: string) => void;
  hidden: boolean;
  /** The active tab's editor (shown in Editor mode, the source of the other modes). */
  active?: boolean;
  /** Where it is shown when visible (split view: over the pane that shows it). */
  style?: CSSProperties;
  handle: Ref<EditorHandle>;
}

/**
 * Editor mode: plain markdown source with highlighting (PRD E-1 ~ E-5).
 * Stays mounted while other modes are shown — invisible but still laid out — so
 * undo history and scroll position survive mode switches and it can be measured.
 */
export function EditorView({ initialText, onChange, hidden, active = true, style, handle }: EditorViewProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const colorPick = useColorChord(hostRef);
  const viewRef = useRef<CMView | null>(null);
  const onChangeRef = useRef(onChange);
  const pendingChange = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mirrors = useRef(new Set<CMView>());
  // Read once: the handle stays the same object for the editor's life (a mirror holds on to it).
  const initialRef = useRef(initialText);

  const reportChange = () => {
    if (pendingChange.current) clearTimeout(pendingChange.current);
    pendingChange.current = null;
    const view = viewRef.current;
    if (view) onChangeRef.current(view.state.doc.toString());
  };
  const reportChangeRef = useRef(reportChange);
  useEffect(() => {
    reportChangeRef.current = reportChange;
  });

  useImperativeHandle(
    handle,
    () => ({
      getText: () => viewRef.current?.state.doc.toString() ?? initialRef.current,
      applyEdit: (edit) => {
        const view = viewRef.current;
        if (!view) return;
        view.dispatch({ changes: { from: edit.from, to: edit.to, insert: edit.insert }, userEvent: 'input.mode' });
      },
      applyChanges: (changes, userEvent) => {
        viewRef.current?.dispatch({
          changes,
          annotations: [synced.of(true), ...(userEvent ? [Transaction.userEvent.of(userEvent)] : [])],
        });
      },
      undo: () => {
        if (viewRef.current) undo(viewRef.current);
      },
      redo: () => {
        if (viewRef.current) redo(viewRef.current);
      },
      openSearch: () => {
        if (viewRef.current) openSearchPanel(viewRef.current);
      },
      getAnchor: () => (viewRef.current ? anchorOf(viewRef.current) : 0),
      reveal: (offset) => {
        if (viewRef.current) revealIn(viewRef.current, offset);
      },
      flushChange: () => {
        if (pendingChange.current) reportChangeRef.current();
      },
      attachMirror: (mirror) => {
        mirrors.current.add(mirror);
        return () => {
          mirrors.current.delete(mirror);
        };
      },
      getState: () => viewRef.current?.state ?? null,
    }),
    [],
  );

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    const view = new CMView({
      parent: hostRef.current!,
      state: EditorState.create({
        doc: initialText,
        extensions: [
          history(),
          keymap.of(historyKeymap),
          sharedExtensions(),
          CMView.updateListener.of((update) => {
            if (!update.docChanged) return;
            // Copy changes made here to the mirrors (not the ones that came from a mirror).
            for (const tr of update.transactions) {
              if (!tr.docChanged || tr.annotation(synced)) continue;
              for (const mirror of mirrors.current)
                mirror.dispatch({ changes: tr.changes, annotations: synced.of(true) });
            }
            if (update.state.doc.length < LARGE_DOC) {
              reportChangeRef.current();
            } else {
              if (pendingChange.current) clearTimeout(pendingChange.current);
              pendingChange.current = setTimeout(() => reportChangeRef.current(), LARGE_DOC_DELAY_MS);
            }
          }),
        ],
      }),
    });
    viewRef.current = view;
    view.focus();
    return () => {
      if (pendingChange.current) clearTimeout(pendingChange.current);
      view.destroy();
      viewRef.current = null;
    };
    // initialText is read once on mount by design (see prop comment).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Coming back from another mode: put the cursor back in the editor.
  useEffect(() => {
    if (!hidden) viewRef.current?.focus();
  }, [hidden]);

  return (
    <>
      <div
        className={hidden ? 'editor-host is-hidden' : 'editor-host'}
        ref={hostRef}
        style={hidden ? undefined : style}
        aria-hidden={hidden}
        data-active={active || undefined}
      />
      {colorPick}
    </>
  );
}

interface MirrorEditorProps {
  /** The document's own editor: the text and the undo history live there. */
  source: EditorHandle;
  active?: boolean;
  /** Offset to scroll to when it opens. */
  initialAnchor: number;
  /** Where it was being read when it closes. */
  onLeave: (anchor: number) => void;
  handle: Ref<EditorHandle>;
}

/**
 * A second editor on the same document, for the other side of a split view (PRD C-12):
 * typing here is passed on to the document's editor (one text, one undo history) and
 * its changes come back here at once. Only the caret and the scroll position are its own.
 */
export function MirrorEditor({ source, active = false, initialAnchor, onLeave, handle }: MirrorEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const colorPick = useColorChord(hostRef);
  const viewRef = useRef<CMView | null>(null);
  const onLeaveRef = useRef(onLeave);
  useEffect(() => {
    onLeaveRef.current = onLeave;
  });

  useImperativeHandle(
    handle,
    () => ({
      getText: () => source.getText(),
      applyEdit: (edit) => source.applyEdit(edit),
      applyChanges: (changes, userEvent) => source.applyChanges(changes, userEvent),
      undo: () => source.undo(),
      redo: () => source.redo(),
      openSearch: () => {
        if (viewRef.current) openSearchPanel(viewRef.current);
      },
      getAnchor: () => (viewRef.current ? anchorOf(viewRef.current) : 0),
      reveal: (offset) => {
        if (viewRef.current) revealIn(viewRef.current, offset);
      },
      flushChange: () => source.flushChange(),
      attachMirror: () => () => {},
      getState: () => viewRef.current?.state ?? null,
    }),
    [source],
  );

  useEffect(() => {
    const view: CMView = new CMView({
      parent: hostRef.current!,
      state: EditorState.create({
        doc: source.getText(),
        extensions: [
          // Undo / redo act on the document's own history.
          keymap.of([
            { key: 'Mod-z', run: () => (source.undo(), true), preventDefault: true },
            { key: 'Mod-y', run: () => (source.redo(), true), preventDefault: true },
            { key: 'Mod-Shift-z', run: () => (source.redo(), true), preventDefault: true },
          ]),
          sharedExtensions(),
        ],
      }),
      dispatchTransactions: (trs) => {
        view.update(trs);
        for (const tr of trs) {
          if (!tr.docChanged || tr.annotation(synced)) continue;
          // The document's editor records it in its history and reports the new text.
          source.applyChanges(tr.changes, tr.annotation(Transaction.userEvent));
        }
      },
    });
    viewRef.current = view;
    const detach = source.attachMirror(view);
    revealIn(view, initialAnchor);
    view.focus();
    return () => {
      onLeaveRef.current(anchorOf(view));
      detach();
      view.destroy();
      viewRef.current = null;
    };
    // Created once per document and pane.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);

  return (
    <>
      <div className="editor-host" ref={hostRef} data-active={active || undefined} />
      {colorPick}
    </>
  );
}

/** Start of the topmost visible line — where the user is looking. */
function anchorOf(view: CMView) {
  const top = view.scrollDOM.getBoundingClientRect().top;
  return view.lineBlockAtHeight(Math.max(0, top - view.documentTop + 1)).from;
}

/** Scrolls so `offset` is at the top and puts the cursor there. */
function revealIn(view: CMView, offset: number) {
  const pos = Math.min(offset, view.state.doc.length);
  view.dispatch({ selection: { anchor: pos }, effects: CMView.scrollIntoView(pos, { y: 'start', yMargin: 24 }) });
}

/** Ctrl+B: bold on / off for each selection (PRD C-17). */
function boldCommand(view: CMView): boolean {
  const { state } = view;
  const changes = state.changeByRange((range) => {
    // Only the marks right around the selection matter: look at a few characters, not the whole text.
    const base = Math.max(0, range.from - 2);
    const text = state.doc.sliceString(base, Math.min(state.doc.length, range.to + 2));
    const e = toggleBold(text, range.from - base, range.to - base);
    return {
      changes: { from: base + e.from, to: base + e.to, insert: e.insert },
      range: EditorSelection.range(base + e.selFrom, base + e.selTo),
    };
  });
  view.dispatch(state.update(changes, { scrollIntoView: true, userEvent: 'input' }));
  return true;
}

/** Colour for each selection (null: its colour taken away), as `<span style="color:…">` (PRD P-19). */
function colorCommand(view: CMView, color: TextColor | null) {
  const { state } = view;
  const changes = state.changeByRange((range) => {
    // Only a span's tags right around the selection matter: a few characters each side.
    const base = Math.max(0, range.from - 40);
    const text = state.doc.sliceString(base, Math.min(state.doc.length, range.to + 10));
    const e = applyTextColor(text, range.from - base, range.to - base, color);
    return {
      changes: { from: base + e.from, to: base + e.to, insert: e.insert },
      range: EditorSelection.range(base + e.selFrom, base + e.selTo),
    };
  });
  view.dispatch(state.update(changes, { scrollIntoView: true, userEvent: 'input' }));
}

/**
 * Ctrl+K, then R / G / B (X / 0: no colour) colours the selected text, as in table cells;
 * the buttons shown meanwhile can be clicked too (PRD P-19). Returns the buttons.
 */
function useColorChord(hostRef: RefObject<HTMLDivElement | null>) {
  const [pick, setPick] = useState<{ x: number; y: number } | null>(null);
  const chord = useRef(false);
  const viewOf = () => {
    const el = hostRef.current?.querySelector<HTMLElement>('.cm-editor');
    return el ? CMView.findFromDOM(el) : null;
  };
  const close = () => {
    chord.current = false;
    setPick(null);
  };
  const closeRef = useRef(close);
  const viewOfRef = useRef(viewOf);
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const onKey = (e: KeyboardEvent) => {
      if (chord.current && !isModifierKey(e)) {
        closeRef.current();
        if (e.code in COLOR_KEYS || e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          const view = viewOfRef.current();
          if (view && e.code in COLOR_KEYS) colorCommand(view, COLOR_KEYS[e.code]);
          return;
        }
      }
      if (!isColorChordKey(e)) return;
      const view = viewOfRef.current();
      const { from, to } = view?.state.selection.main ?? { from: 0, to: 0 };
      const start = view?.coordsAtPos(from);
      const end = view?.coordsAtPos(to);
      if (!start || !end) return;
      e.preventDefault();
      e.stopPropagation();
      chord.current = true;
      setPick(colorPickPlace({ top: Math.min(start.top, end.top), right: end.right, bottom: end.bottom }));
    };
    const onDown = (e: PointerEvent) => {
      if (chord.current && !(e.target as Element | null)?.closest?.('.color-pick')) closeRef.current();
    };
    host.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onDown, true);
    return () => {
      host.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, [hostRef]);
  const onPick = (color: TextColor | null) => {
    close();
    const view = viewOf();
    if (view) colorCommand(view, color);
  };
  return pick ? <ColorPick x={pick.x} y={pick.y} onPick={onPick} /> : null;
}

/** Everything both kinds of editor share (look, markdown, search, keys) except the undo history. */
function sharedExtensions(): Extension[] {
  return [
    drawSelection(),
    highlightActiveLine(),
    CMView.lineWrapping,
    markdown({ base: markdownLanguage, codeLanguages: languages }), // includes list continuation on Enter
    syntaxHighlighting(markdownHighlight),
    search({ top: true }),
    keymap.of([
      { key: 'Mod-b', run: boldCommand, preventDefault: true },
      ...defaultKeymap,
      ...searchKeymap,
      indentWithTab,
    ]),
    EditorState.phrases.of(KOREAN_PHRASES),
    editorTheme,
  ];
}

const markdownHighlight = HighlightStyle.define([
  { tag: tags.heading1, fontWeight: '700', fontSize: '1.3em', color: 'var(--md-heading)' },
  { tag: tags.heading2, fontWeight: '700', fontSize: '1.15em', color: 'var(--md-heading)' },
  { tag: [tags.heading3, tags.heading4, tags.heading5, tags.heading6], fontWeight: '700', color: 'var(--md-heading)' },
  { tag: tags.strong, fontWeight: '700' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
  { tag: [tags.link, tags.url], color: 'var(--accent)' },
  { tag: tags.monospace, fontFamily: 'var(--font-mono)', color: 'var(--md-code)' },
  { tag: tags.quote, color: 'var(--fg-muted)', fontStyle: 'italic' },
  // Markdown syntax marks (#, -, >, ```), not the list text itself.
  { tag: tags.processingInstruction, color: 'var(--md-marker)' },
  { tag: [tags.meta, tags.contentSeparator], color: 'var(--fg-muted)' },
  { tag: tags.keyword, color: 'var(--md-keyword)' },
  { tag: [tags.string, tags.special(tags.string)], color: 'var(--md-string)' },
  { tag: tags.comment, color: 'var(--fg-muted)', fontStyle: 'italic' },
  { tag: [tags.number, tags.bool], color: 'var(--md-number)' },
]);

const editorTheme = CMView.theme({
  '&': { height: '100%', backgroundColor: 'var(--bg)', color: 'var(--fg)', fontSize: '15px' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: '1.7' },
  '.cm-content': {
    maxWidth: 'var(--doc-width, 860px)',
    margin: '0 auto',
    padding: '24px 32px 40vh',
    caretColor: 'var(--fg)',
  },
  '.cm-activeLine': { backgroundColor: 'color-mix(in srgb, var(--fg) 4%, transparent)' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection': {
    backgroundColor: 'color-mix(in srgb, var(--accent) 30%, transparent) !important',
  },
  '.cm-cursor': { borderLeftColor: 'var(--fg)' },
  '.cm-panels': { backgroundColor: 'var(--bg-soft)', color: 'var(--fg)', borderColor: 'var(--border)' },
  '.cm-panels input, .cm-panels button': { color: 'var(--fg)' },
  '.cm-searchMatch': { backgroundColor: 'color-mix(in srgb, #f2cc60 40%, transparent)' },
});

const KOREAN_PHRASES = {
  Find: '찾기',
  Replace: '바꿀 내용',
  next: '다음',
  previous: '이전',
  all: '모두',
  'match case': '대소문자 구분',
  regexp: '정규식',
  'by word': '단어 단위',
  replace: '바꾸기',
  'replace all': '모두 바꾸기',
  close: '닫기',
  'Go to line': '줄 이동',
  go: '이동',
};
