import { Plugin, PluginKey, type EditorState, type Transaction } from '@milkdown/kit/prose/state';
import type { EditorView } from '@milkdown/kit/prose/view';
import type { NodeType } from '@milkdown/kit/prose/model';
import { lift, setBlockType, wrapIn } from '@milkdown/kit/prose/commands';
import { liftListItem, wrapInList } from '@milkdown/kit/prose/schema-list';

type Command = (state: EditorState, dispatch?: (tr: Transaction) => void) => boolean;

export interface FormatItem {
  label: string;
  /** Turns the current line into this format (after it was made a plain paragraph). */
  apply: (view: EditorView) => void;
}

const run = (view: EditorView, command: Command) => command(view.state, view.dispatch);

/** Lifts the line out of any list and quote, so it is a plain top-level line again. */
function unwrap(view: EditorView) {
  const { list_item: item } = view.state.schema.nodes;
  for (let i = 0; i < 8; i++) {
    const { $from } = view.state.selection;
    let changed = false;
    for (let d = $from.depth; d > 0 && !changed; d--) {
      const name = $from.node(d).type.name;
      if (name === 'list_item' && item) changed = run(view, liftListItem(item));
      else if (name === 'blockquote') changed = run(view, lift);
    }
    if (!changed) return;
  }
}

function textblock(type: NodeType | undefined, attrs?: Record<string, unknown>) {
  return (view: EditorView) => {
    unwrap(view);
    if (type) run(view, setBlockType(type, attrs));
  };
}

function list(name: 'bullet_list' | 'ordered_list', checked?: boolean) {
  return (view: EditorView) => {
    unwrap(view);
    const { nodes } = view.state.schema;
    run(view, setBlockType(nodes.paragraph));
    if (!nodes[name] || !run(view, wrapInList(nodes[name]))) return;
    if (checked === undefined) return;
    // A task list is a bullet list whose items carry `checked` (Milkdown GFM).
    const { $from } = view.state.selection;
    for (let d = $from.depth; d > 0; d--) {
      if ($from.node(d).type.name === 'list_item') {
        view.dispatch(view.state.tr.setNodeAttribute($from.before(d), 'checked', checked));
        return;
      }
    }
  };
}

function quote(view: EditorView) {
  unwrap(view);
  const { nodes } = view.state.schema;
  run(view, setBlockType(nodes.paragraph));
  if (nodes.blockquote) run(view, wrapIn(nodes.blockquote));
}

function items(view: EditorView): FormatItem[] {
  const { nodes } = view.state.schema;
  return [
    { label: '본문', apply: textblock(nodes.paragraph) },
    { label: '제목 1', apply: textblock(nodes.heading, { level: 1 }) },
    { label: '제목 2', apply: textblock(nodes.heading, { level: 2 }) },
    { label: '제목 3', apply: textblock(nodes.heading, { level: 3 }) },
    { label: '글머리 목록', apply: list('bullet_list') },
    { label: '번호 목록', apply: list('ordered_list') },
    { label: '체크리스트', apply: list('bullet_list', false) },
    { label: '인용', apply: quote },
    { label: '코드 블록', apply: textblock(nodes.code_block) },
  ];
}

export const formatMenuKey = new PluginKey('formatMenu');

/**
 * Typing "/" and a space at the start of a line that already has text opens a small
 * menu that changes that line's format (UPDATE_NEEDS round 3, item 3). The "/" is
 * removed; ↑↓ choose, Enter applies, Esc (or a click elsewhere) closes it. On an
 * empty line Crepe's own "/" menu keeps working as before.
 */
export function formatMenuPlugin(extra: FormatItem[] = []): Plugin {
  let menu: { el: HTMLElement; list: FormatItem[]; index: number } | null = null;
  let editorView: EditorView | null = null;

  const close = () => {
    menu?.el.remove();
    menu = null;
  };
  const highlight = () => {
    if (!menu) return;
    [...menu.el.children].forEach((c, i) => c.classList.toggle('active', i === menu!.index));
  };
  const choose = (index: number) => {
    const view = editorView;
    const item = menu?.list[index];
    close();
    if (!view || !item) return;
    item.apply(view);
    view.focus();
  };
  const open = (view: EditorView) => {
    close();
    const list = [...items(view), ...extra];
    const el = document.createElement('div');
    // "milkdown" in the class name: BlockEditor treats clicks in it as inside the editor.
    el.className = 'milkdown-format-menu';
    el.setAttribute('role', 'listbox');
    el.setAttribute('aria-label', '줄 형식');
    list.forEach((item, i) => {
      const option = document.createElement('div');
      option.className = 'milkdown-format-menu-item';
      option.setAttribute('role', 'option');
      option.textContent = item.label;
      option.addEventListener('mousedown', (e) => {
        e.preventDefault(); // keep the editor focused and its selection
        choose(i);
      });
      option.addEventListener('mousemove', () => {
        if (menu && menu.index !== i) {
          menu.index = i;
          highlight();
        }
      });
      el.appendChild(option);
    });
    const at = view.coordsAtPos(view.state.selection.from);
    el.style.left = `${Math.round(at.left)}px`;
    el.style.top = `${Math.round(at.bottom + 4)}px`;
    document.body.appendChild(el);
    // Keep it inside the window.
    const r = el.getBoundingClientRect();
    if (r.bottom > window.innerHeight - 8) el.style.top = `${Math.max(8, Math.round(at.top - r.height - 4))}px`;
    if (r.right > window.innerWidth - 8) el.style.left = `${Math.max(8, window.innerWidth - r.width - 8)}px`;
    menu = { el, list, index: 0 };
    highlight();
  };

  return new Plugin({
    key: formatMenuKey,
    view(view) {
      editorView = view;
      return { destroy: close };
    },
    props: {
      handleTextInput(view, from, to, text) {
        if (text !== ' ' || from !== to) return false;
        const $from = view.state.doc.resolve(from);
        if (!$from.parent.isTextblock || $from.parent.type.name === 'code_block') return false;
        // "/" is the only thing before the cursor on this line, and the line has more text.
        const before = $from.parent.textBetween(0, $from.parentOffset);
        const after = $from.parent.textBetween($from.parentOffset, $from.parent.content.size);
        if (before !== '/' || !after.trim()) return false;
        view.dispatch(view.state.tr.delete(from - 1, from));
        open(view);
        return true;
      },
      handleKeyDown(_view, e) {
        if (!menu) return false;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          const n = menu.list.length;
          menu.index = (menu.index + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
          highlight();
          return true;
        }
        if (e.key === 'Enter' || e.key === 'Tab') {
          choose(menu.index);
          return true;
        }
        if (e.key === 'Escape') {
          close();
          e.stopPropagation(); // only closes the menu, not the block editor
          return true;
        }
        close();
        return false;
      },
      handleDOMEvents: {
        blur: () => {
          close();
          return false;
        },
        mousedown: () => {
          close();
          return false;
        },
      },
    },
  });
}
