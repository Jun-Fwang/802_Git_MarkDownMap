import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { findAll, replaceAllInBlocks, replaceInBlock } from '../../core/markdown/findReplace';
import type { TextEdit } from '../../core/treeOps/treeOps';

interface PreviewFindProps {
  scrollRef: RefObject<HTMLDivElement | null>;
  text: string;
  onEdit: (edit: TextEdit) => void;
  onClose: () => void;
  /** Text to search for when opened (the selection), and a counter that changes on each Ctrl+F. */
  seed: string;
  opened: number;
}

interface Match {
  range: Range;
  /** The rendered block it is in ([data-block] with its source range). */
  block: HTMLElement;
  /** Its place among the block's matches: the same place among the block source's matches. */
  index: number;
}

/** Text nodes the reader sees in a block (not its buttons: fold, copy, colour). */
function textNodes(block: HTMLElement): Text[] {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) =>
      n.parentElement?.closest('button, [aria-hidden="true"], .katex-mathml')
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  });
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n as Text);
  return nodes;
}

/** Every match shown in the Preview, in reading order. */
function collect(root: HTMLElement, query: string, matchCase: boolean): Match[] {
  const matches: Match[] = [];
  if (!query) return matches;
  for (const block of root.querySelectorAll<HTMLElement>('[data-block][data-from][data-to]')) {
    if (block.closest('.editing, [aria-hidden="true"]')) continue;
    const nodes = textNodes(block);
    const starts: number[] = [];
    let all = '';
    for (const n of nodes) {
      starts.push(all.length);
      all += n.data;
    }
    const at = (offset: number, end: boolean): [Text, number] => {
      // The node holding `offset` (for an end offset, the node it ends in).
      let i = nodes.length - 1;
      while (i > 0 && (end ? starts[i] >= offset : starts[i] > offset)) i--;
      return [nodes[i], offset - starts[i]];
    };
    findAll(all, query, matchCase).forEach((start, index) => {
      const range = document.createRange();
      range.setStart(...at(start, false));
      range.setEnd(...at(start + query.length, true));
      matches.push({ range, block, index });
    });
  }
  return matches;
}

const highlights = () => (typeof CSS !== 'undefined' && 'highlights' in CSS ? CSS.highlights : null);

/** Ctrl+F in Preview (PRD P-24): find in the text as shown, and replace it in the markdown source. */
export function PreviewFind({ scrollRef, text, onEdit, onClose, seed, opened }: PreviewFindProps) {
  const [query, setQuery] = useState(seed);
  const [replacement, setReplacement] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [current, setCurrent] = useState(0);
  const [count, setCount] = useState(0);
  const [note, setNote] = useState('');
  const matches = useRef<Match[]>([]);
  const findInput = useRef<HTMLInputElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  /** Scroll the current match into view after the next search (set by moving through matches). */
  const reveal = useRef(true);

  // Each Ctrl+F: take the selection (if any) and select the search text.
  const [seenOpen, setSeenOpen] = useState(opened);
  if (seenOpen !== opened) {
    setSeenOpen(opened);
    if (seed) setQuery(seed);
  }
  useLayoutEffect(() => {
    findInput.current?.focus();
    findInput.current?.select();
  }, [opened]);

  const paint = useCallback(
    (list: Match[], cur: number) => {
      const hl = highlights();
      if (!hl) return;
      hl.set('find-match', new Highlight(...list.map((m) => m.range)));
      hl.set('find-current', new Highlight(...(list[cur] ? [list[cur].range] : [])));
      const scroller = scrollRef.current;
      if (reveal.current && list[cur] && scroller) {
        reveal.current = false;
        const box = list[cur].range.getBoundingClientRect();
        const view = scroller.getBoundingClientRect();
        if (box.top < view.top + 48 || box.bottom > view.bottom - 16)
          scroller.scrollTop += box.top - view.top - view.height / 3;
      }
    },
    [scrollRef],
  );

  const search = useCallback(() => {
    const root = scrollRef.current;
    if (!root) return;
    const list = collect(root, query, matchCase);
    matches.current = list;
    setCount(list.length);
    setCurrent((cur) => {
      const next = list.length ? Math.min(cur, list.length - 1) : 0;
      paint(list, next);
      return next;
    });
  }, [scrollRef, query, matchCase, paint]);

  // Search again when the query or the document changes, and when the Preview redraws
  // (an edit, a fold): the old ranges point at replaced nodes.
  useEffect(() => {
    search();
    const root = scrollRef.current;
    if (!root) return;
    let frame = 0;
    const observer = new MutationObserver((records) => {
      if (records.every((r) => barRef.current?.contains(r.target))) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(search);
    });
    observer.observe(root, { subtree: true, childList: true, characterData: true });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [search, scrollRef, text]);

  useEffect(
    () => () => {
      highlights()?.delete('find-match');
      highlights()?.delete('find-current');
    },
    [],
  );

  const changeQuery = (q: string) => {
    reveal.current = true;
    setNote('');
    setCurrent(0);
    setQuery(q);
  };

  const move = (step: number) => {
    const n = matches.current.length;
    if (!n) return;
    reveal.current = true;
    setNote('');
    const next = (current + step + n) % n;
    setCurrent(next);
    paint(matches.current, next);
  };

  const replaceOne = () => {
    const m = matches.current[current];
    if (!m) return;
    const edit = replaceInBlock(
      text,
      Number(m.block.dataset.from),
      Number(m.block.dataset.to),
      query,
      m.index,
      matches.current.filter((o) => o.block === m.block).length,
      replacement,
      matchCase,
    );
    if (!edit) {
      setNote('서식이 섞인 곳이라 바꿀 수 없어요. Plain text 모드에서 바꿔 주세요.');
      move(1);
      return;
    }
    setNote('');
    reveal.current = true;
    // A replacement holding the query: go past it, not onto it again.
    setCurrent(current + findAll(replacement, query, matchCase).length);
    onEdit(edit);
  };

  const replaceAll = () => {
    const seenIn = new Map<HTMLElement, number>();
    for (const m of matches.current) seenIn.set(m.block, (seenIn.get(m.block) ?? 0) + 1);
    const blocks = [...seenIn].map(([b, seen]) => ({
      from: Number(b.dataset.from),
      to: Number(b.dataset.to),
      seen,
    }));
    const seen = matches.current.length;
    const result = replaceAllInBlocks(text, blocks, query, replacement, matchCase);
    if (!result) {
      if (seen) setNote('서식이 섞인 곳이라 바꿀 수 없어요. Plain text 모드에서 바꿔 주세요.');
      return;
    }
    setNote(
      result.count < seen
        ? `${result.count}곳을 바꿨어요. 서식이 섞인 ${seen - result.count}곳은 그대로예요.`
        : `${result.count}곳을 바꿨어요.`,
    );
    onEdit(result.edit);
  };

  // Esc closes the bar while the focus is in it, or nowhere (a button that just became
  // disabled drops it); not while a block or cell is being edited.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const at = document.activeElement;
      if (at && at !== document.body && !barRef.current?.contains(at)) return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="preview-find-anchor">
      <div className="preview-find" ref={barRef} role="search" aria-label="찾기 / 바꾸기">
        <div className="preview-find-row">
          <input
            ref={findInput}
            value={query}
            placeholder="찾기"
            aria-label="찾을 내용"
            onChange={(e) => changeQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                move(e.shiftKey ? -1 : 1);
              }
            }}
          />
          <span className="preview-find-count" aria-live="polite">
            {query ? (count ? `${current + 1}/${count}` : '없음') : ''}
          </span>
          <button
            className={matchCase ? 'on' : undefined}
            aria-pressed={matchCase}
            onClick={() => {
              reveal.current = true;
              setMatchCase(!matchCase);
            }}
            title="대소문자 구분"
          >
            Aa
          </button>
          <button onClick={() => move(-1)} disabled={!count} title="이전 (Shift+Enter)" aria-label="이전">
            ↑
          </button>
          <button onClick={() => move(1)} disabled={!count} title="다음 (Enter)" aria-label="다음">
            ↓
          </button>
          <button onClick={onClose} title="닫기 (Esc)" aria-label="닫기">
            ✕
          </button>
        </div>
        <div className="preview-find-row">
          <input
            value={replacement}
            placeholder="바꾸기"
            aria-label="바꿀 내용"
            onChange={(e) => setReplacement(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                replaceOne();
              }
            }}
          />
          <button onClick={replaceOne} disabled={!count} title="바꾸기 (Enter)">
            바꾸기
          </button>
          <button onClick={replaceAll} disabled={!count} title="보이는 곳 모두 바꾸기">
            모두 바꾸기
          </button>
        </div>
        {note && <div className="preview-find-note">{note}</div>}
      </div>
    </div>
  );
}
