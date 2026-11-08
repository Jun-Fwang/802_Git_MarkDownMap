import { useEffect, useRef } from 'react';
import { EditorState } from '@codemirror/state';
import { EditorView as CMView, drawSelection, highlightActiveLine, keymap } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { search, searchKeymap } from '@codemirror/search';
import { tags } from '@lezer/highlight';

interface EditorViewProps {
  /** Initial text. Later changes to this prop are ignored — remount (key) to load another file. */
  initialText: string;
  onChange: (text: string) => void;
  hidden: boolean;
}

/**
 * Editor mode: plain markdown source with highlighting (PRD E-1 ~ E-5).
 * Stays mounted while other modes are shown, so undo history survives mode switches.
 */
export function EditorView({ initialText, onChange, hidden }: EditorViewProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<CMView | null>(null);
  const onChangeRef = useRef(onChange);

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
          drawSelection(),
          highlightActiveLine(),
          CMView.lineWrapping,
          markdown({ base: markdownLanguage, codeLanguages: languages }), // includes list continuation on Enter
          syntaxHighlighting(markdownHighlight),
          search({ top: true }),
          keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
          EditorState.phrases.of(KOREAN_PHRASES),
          editorTheme,
          CMView.updateListener.of((update) => {
            if (update.docChanged) onChangeRef.current(update.state.doc.toString());
          }),
        ],
      }),
    });
    viewRef.current = view;
    view.focus();
    return () => {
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

  return <div className="editor-host" ref={hostRef} hidden={hidden} />;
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
  '.cm-content': { maxWidth: '860px', margin: '0 auto', padding: '24px 32px 40vh', caretColor: 'var(--fg)' },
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
