/**
 * treeOps — mind-map edits expressed as changes to the markdown source
 * (PLAN §2.3, Step 3). Every operation takes the current text and its outline,
 * and returns the new text plus one minimal TextEdit so the editor can apply it
 * as a single undo step. Only the moved/edited lines change; everything else in
 * the file stays byte-for-byte the same.
 *
 * Level rules (PRD D-5):
 * - Under a heading → a heading one level deeper (a list item if that would pass
 *   level 6). A list item dropped onto a heading whose last child is a list
 *   joins that list instead.
 * - Under or next to a list item → a list item; a moved heading's whole subtree
 *   becomes nested list items, its body indented into the item.
 * - Next to a heading → a heading at that heading's level.
 */
import { styleComment, type NodeStyle } from '../outline/nodeStyle';
import { allNodes, type OutlineNode, type Range } from '../outline/outline';

export interface TextEdit {
  from: number;
  to: number;
  insert: string;
}

export interface TreeOpResult {
  /** The whole new document. */
  text: string;
  /** Minimal single change that turns the old text into `text`. */
  edit: TextEdit;
  /** Offset in `text` of the node to select next (pass to findNodeAtOffset on the new outline). */
  focus: number;
}

export type DropTarget = { kind: 'child' | 'before' | 'after'; targetId: string };

// ---------------------------------------------------------------------------
// Public operations
// ---------------------------------------------------------------------------

/** Changes a node's label. The virtual root (file name) cannot be renamed. */
export function renameNode(text: string, root: OutlineNode, id: string, title: string): TreeOpResult | null {
  const node = findById(root, id);
  if (!node || (node.kind === 'root' && node.depth === 0)) return null;
  const label = sanitizeTitle(title);
  if (node.labelRange) {
    return finish(text, splice(text, node.labelRange[0], node.labelRange[1], label), node.sectionRange[0]);
  }
  // Empty heading ("##") or empty list item ("- "): rewrite the rest of the line after the syntax.
  const ls = lineStart(text, node.sectionRange[0]);
  const line = lineAt(text, ls);
  const syntax =
    node.kind === 'listItem' ? (LIST_LINE.exec(line)?.slice(1, 3).join('') ?? '') : (/^#{1,6}/.exec(line)?.[0] ?? '');
  // Keep a style comment that is the whole label ("## <!-- mm:... -->").
  const end = node.styleRange ? node.styleRange[0] : ls + line.length;
  const insert = ' ' + label + (node.styleRange ? ' ' : '');
  return finish(text, splice(text, ls + syntax.length, end, insert), node.sectionRange[0]);
}

/**
 * Sets (or with an empty style, removes) the mind-map style comment of a node,
 * optionally of its whole subtree too (PRD M-10, D-9). Only the comments change;
 * nodes without a label (and the virtual root) are skipped.
 * Returns null when nothing would change.
 */
export function setNodeStyle(
  text: string,
  root: OutlineNode,
  id: string,
  style: NodeStyle,
  withDescendants = false,
): TreeOpResult | null {
  const node = findById(root, id);
  if (!node) return null;
  const comment = styleComment(style);
  const targets = (withDescendants ? allNodes(node) : [node]).filter((n) => n.labelRange || n.styleRange);
  const edits: TextEdit[] = [];
  for (const n of targets) {
    if (n.styleRange) {
      // Replace the comment; removing it also drops the spaces before it.
      let from = n.styleRange[0];
      if (!comment) while (from > 0 && (text[from - 1] === ' ' || text[from - 1] === '\t')) from--;
      if (text.slice(n.styleRange[0], n.styleRange[1]) !== comment) {
        edits.push({ from, to: n.styleRange[1], insert: comment });
      }
    } else if (comment) {
      const at = n.labelRange![1];
      edits.push({ from: at, to: at, insert: ' ' + comment });
    }
  }
  if (!edits.length) return null;
  let next = text;
  for (const e of edits.sort((a, b) => b.from - a.from)) next = applyEdit(next, e);
  return finish(text, next, node.sectionRange[0]);
}

/** Adds a new last child (XMind Tab). */
export function addChild(text: string, root: OutlineNode, parentId: string, title: string): TreeOpResult | null {
  const parent = findById(root, parentId);
  if (!parent) return null;
  const placement = placeAsChild(text, parent, true);
  return insertNew(text, placement, sanitizeTitle(title), true);
}

/** Adds a new sibling right after a node (XMind Enter). The root has no siblings. */
export function addSibling(text: string, root: OutlineNode, id: string, title: string): TreeOpResult | null {
  const node = findById(root, id);
  if (!node || node.kind === 'root') return null;
  const placement = placeNextTo(text, node, 'after');
  return insertNew(text, placement, sanitizeTitle(title), true);
}

/** Removes a node with its body and all descendants. The root cannot be deleted. */
export function deleteNode(text: string, root: OutlineNode, id: string): TreeOpResult | null {
  const node = findById(root, id);
  if (!node || node.kind === 'root') return null;
  const parent = findParent(root, id)!;
  const index = parent.children.indexOf(node);
  // Focus moves to the previous sibling, else the parent; both start before the removed text.
  const focus = index > 0 ? parent.children[index - 1].sectionRange[0] : parent.sectionRange[0];
  const [s, e] = blockRange(text, node);
  return finish(text, joinAfterRemoval(text.slice(0, s), text.slice(e), node.kind === 'heading'), focus);
}

/**
 * Moves a node (with its body and subtree) next to or under another node.
 * Returns null for impossible moves (the root, onto itself or into its own subtree).
 */
export function moveNode(text: string, root: OutlineNode, id: string, target: DropTarget): TreeOpResult | null {
  const node = findById(root, id);
  const targetNode = findById(root, target.targetId);
  if (!node || !targetNode || node.kind === 'root' || node === targetNode) return null;
  if (isDescendant(node, targetNode)) return null;

  const placement =
    target.kind === 'child'
      ? placeAsChild(text, targetNode, node.kind === 'listItem')
      : targetNode.kind === 'root'
        ? null
        : placeNextTo(text, targetNode, target.kind);
  if (!placement) return null;

  const block = serialize(text, node, placement);
  const [s, e] = blockRange(text, node);
  const isHeadingBlock = node.kind === 'heading';
  const blank = usesBlankLinesAroundHeadings(text);
  let next: { text: string; pos: number };
  if (placement.at <= s) {
    const rest = joinAfterRemoval(text.slice(placement.at, s), text.slice(e), isHeadingBlock);
    next = insertBlock(text.slice(0, placement.at), block, rest, placement.as.kind, blank);
  } else if (placement.at >= e) {
    const head = joinAfterRemoval(text.slice(0, s), text.slice(e, placement.at), isHeadingBlock);
    next = insertBlock(head, block, text.slice(placement.at), placement.as.kind, blank);
  } else {
    return null; // inside its own block: rejected above, kept as a guard
  }
  if (next.text === text) return null;
  return finish(text, next.text, next.pos + leadingSpaces(block));
}

/** Applies a TextEdit to a string. */
export function applyEdit(text: string, edit: TextEdit): string {
  return text.slice(0, edit.from) + edit.insert + text.slice(edit.to);
}

// ---------------------------------------------------------------------------
// Placement: where a node goes and what it becomes
// ---------------------------------------------------------------------------

type As = { kind: 'heading'; level: number } | { kind: 'list'; indent: number; marker: string };
interface Placement {
  /** Insertion offset in the original text (a line start or the end of the text). */
  at: number;
  as: As;
}

function placeAsChild(text: string, parent: OutlineNode, joinList: boolean): Placement {
  const last = parent.children[parent.children.length - 1];
  if (parent.kind === 'listItem') {
    if (last) {
      const info = listInfo(text, last);
      return {
        at: lineEndIncl(text, last.sectionRange[1]),
        as: { kind: 'list', indent: info.indent, marker: info.marker },
      };
    }
    const info = listInfo(text, parent);
    return {
      at: lineEndIncl(text, parent.sectionRange[1]),
      as: { kind: 'list', indent: info.contentCol, marker: bulletLike(info.marker) },
    };
  }
  // Root or heading.
  if (joinList && last?.kind === 'listItem') {
    const info = listInfo(text, last);
    return {
      at: lineEndIncl(text, last.sectionRange[1]),
      as: { kind: 'list', indent: info.indent, marker: info.marker },
    };
  }
  const level = parent.kind === 'root' && parent.depth === 0 ? virtualRootChildLevel(parent) : parent.depth + 1;
  const at = parent.sectionRange[1];
  return level > 6 ? { at, as: { kind: 'list', indent: 0, marker: '-' } } : { at, as: { kind: 'heading', level } };
}

function placeNextTo(text: string, target: OutlineNode, side: 'before' | 'after'): Placement {
  if (target.kind === 'listItem') {
    const info = listInfo(text, target);
    const at = side === 'before' ? lineStart(text, target.sectionRange[0]) : lineEndIncl(text, target.sectionRange[1]);
    return { at, as: { kind: 'list', indent: info.indent, marker: info.marker } };
  }
  const at = side === 'before' ? target.sectionRange[0] : target.sectionRange[1];
  return { at, as: { kind: 'heading', level: target.depth } };
}

/** Level for a new top-level heading under a virtual root: match existing ones, else `##`. */
function virtualRootChildLevel(root: OutlineNode): number {
  const levels = root.children.filter((c) => c.kind === 'heading').map((c) => c.depth);
  return levels.length ? Math.min(...levels) : 2;
}

// ---------------------------------------------------------------------------
// Serialization of a moved subtree into its new form
// ---------------------------------------------------------------------------

function serialize(text: string, node: OutlineNode, placement: Placement): string {
  const as = placement.as;
  if (as.kind === 'heading') {
    if (node.kind === 'heading' && node.depth === as.level) {
      // Same form and level: copy the source exactly.
      return text.slice(node.sectionRange[0], node.sectionRange[1]).replace(/\s+$/, '');
    }
    return asHeading(text, node, as.level);
  }
  if (node.kind === 'listItem') return reindentListItem(text, node, as.indent, as.marker);
  return asListItem(text, node, as.indent, as.marker);
}

/** Node (and subtree) as a heading section at `level`. */
function asHeading(text: string, node: OutlineNode, level: number): string {
  if (level > 6) return asListItem(text, node, 0, '-');
  const out: string[] = ['#'.repeat(level) + ' ' + labelWithStyle(text, node)];
  let prevWasList = false;
  for (const part of partsInOrder(node)) {
    let chunk: string;
    let isList = false;
    if ('range' in part) {
      chunk = dedentBlock(text, part.range);
    } else if (part.node.kind === 'heading') {
      chunk = asHeading(text, part.node, level + 1);
      isList = level + 1 > 6;
    } else {
      const info = listInfo(text, part.node);
      chunk = reindentListItem(text, part.node, 0, info.marker);
      isList = true;
    }
    out.push((isList && prevWasList ? '\n' : '\n\n') + chunk);
    prevWasList = isList;
  }
  return out.join('');
}

/** Node (and subtree) as a list item at `indent` with `marker`; headings below become nested items. */
function asListItem(text: string, node: OutlineNode, indent: number, marker: string): string {
  const content = indent + marker.length + 1;
  const task = node.task === true ? '[x] ' : node.task === false ? '[ ] ' : '';
  const out: string[] = [' '.repeat(indent) + marker + ' ' + task + labelWithStyle(text, node)];
  let prevWasBody = false;
  for (const part of partsInOrder(node)) {
    if ('range' in part) {
      out.push('\n\n' + indentLines(dedentBlock(text, part.range), content));
      prevWasBody = true;
    } else {
      const child =
        part.node.kind === 'listItem'
          ? reindentListItem(text, part.node, content, listInfo(text, part.node).marker)
          : asListItem(text, part.node, content, '-');
      out.push((prevWasBody ? '\n\n' : '\n') + child);
      prevWasBody = false;
    }
  }
  return out.join('');
}

/**
 * Moves a list item's raw lines to a new indent/marker. Nested lines shift by
 * the change in content column, so nested lists and bodies keep their shape.
 */
function reindentListItem(text: string, node: OutlineNode, indent: number, marker: string): string {
  const [s, e] = blockRange(text, node);
  const lines = text.slice(s, e).replace(/\n$/, '').split('\n');
  const from = listInfo(text, node);
  const to = indent + marker.length + 1;
  const delta = to - from.contentCol;
  const first = ' '.repeat(indent) + marker + ' ' + lines[0].slice(from.contentCol);
  const rest = lines.slice(1).map((line) => {
    if (!line.trim()) return '';
    if (delta >= 0) return ' '.repeat(delta) + line;
    const lead = line.length - line.trimStart().length;
    return line.slice(Math.min(lead, -delta));
  });
  return [first.replace(/\s+$/, ''), ...rest].join('\n');
}

type Part = { range: Range } | { node: OutlineNode };

/** Body blocks and children in source order (bodies may sit between nested lists). */
function partsInOrder(node: OutlineNode): Part[] {
  const parts: Array<Part & { start: number }> = [
    ...node.bodyRanges.map((range) => ({ range, start: range[0] })),
    ...node.children.map((child) => ({ node: child, start: child.sectionRange[0] })),
  ];
  return parts.sort((a, b) => a.start - b.start);
}

/** The label's markdown source on one line (keeps inline formatting such as **bold**). */
function labelSource(text: string, node: OutlineNode): string {
  if (!node.labelRange) return '';
  return text
    .slice(node.labelRange[0], node.labelRange[1])
    .split('\n')
    .map((l) => l.trim())
    .join(' ');
}

/** The label plus its style comment, if any (kept when a node changes form). */
function labelWithStyle(text: string, node: OutlineNode): string {
  const label = labelSource(text, node);
  if (!node.styleRange) return label;
  const comment = text.slice(node.styleRange[0], node.styleRange[1]);
  return label ? `${label} ${comment}` : comment;
}

/** A body block's source with its own indentation removed. */
function dedentBlock(text: string, [start, end]: Range): string {
  const col = start - lineStart(text, start);
  const lines = text.slice(start, end).split('\n');
  return lines
    .map((line, i) => {
      if (i === 0) return line;
      const lead = line.length - line.trimStart().length;
      return line.slice(Math.min(lead, col));
    })
    .join('\n');
}

const indentLines = (block: string, n: number) =>
  block
    .split('\n')
    .map((line) => (line.trim() ? ' '.repeat(n) + line : ''))
    .join('\n');

// ---------------------------------------------------------------------------
// Inserting and removing blocks with sensible blank lines
// ---------------------------------------------------------------------------

function insertNew(text: string, placement: Placement, label: string, bumpOrdered: boolean): TreeOpResult {
  const as = placement.as;
  const block =
    as.kind === 'heading'
      ? '#'.repeat(as.level) + ' ' + label
      : ' '.repeat(as.indent) + (bumpOrdered ? nextMarker(as.marker) : as.marker) + ' ' + label;
  const next = insertBlock(
    text.slice(0, placement.at),
    block,
    text.slice(placement.at),
    as.kind,
    usesBlankLinesAroundHeadings(text),
  );
  return finish(text, next.text, next.pos + leadingSpaces(block));
}

/**
 * Puts `block` between `left` and `right`.
 * Headings get a blank line on both sides; list lines join the surrounding list directly.
 */
function insertBlock(
  left: string,
  block: string,
  right: string,
  kind: 'heading' | 'list',
  blankAroundHeadings: boolean,
): { text: string; pos: number } {
  if (kind === 'heading') {
    // Follow the document's style: blank lines around headings only if it already uses them
    // (always after a paragraph, so the heading does not look glued to it).
    let pre = left;
    if (pre && !pre.endsWith('\n')) pre += '\n';
    const prevLine = lastLine(pre);
    const wantBlank = blankAroundHeadings || (prevLine.trim() !== '' && !/^#{1,6}(\s|$)/.test(prevLine));
    if (pre && wantBlank && !pre.endsWith('\n\n')) pre += '\n';
    const r = right.replace(/^\n+/, '');
    const sep = blankAroundHeadings || (r && !/^#{1,6}(\s|$)/.test(r)) ? '\n\n' : '\n';
    return { text: pre + block + (r ? sep + r : '\n'), pos: pre.length };
  }
  let pre = left;
  if (pre && !pre.endsWith('\n')) pre += '\n';
  const prevLine = lastLine(pre);
  // After a paragraph, a list needs a blank line to start.
  if (prevLine.trim() && !LIST_LINE.test(prevLine) && !/^\s/.test(prevLine) && !/^#{1,6}(\s|$)/.test(prevLine)) {
    pre += '\n';
  }
  let post = right;
  const nextLine = lineAt(post, 0);
  // Before a paragraph, end the list with a blank line (otherwise it would continue the item).
  if (
    post &&
    nextLine.trim() &&
    !LIST_LINE.test(nextLine) &&
    !/^\s/.test(nextLine) &&
    !/^#{1,6}(\s|$)/.test(nextLine)
  ) {
    post = '\n' + post;
  }
  return { text: pre + block + '\n' + post, pos: pre.length };
}

/**
 * Joins the text around a removed block, leaving the surrounding spacing as it was.
 * Only a removal at the very end trims the leftover blank lines to one newline.
 */
function joinAfterRemoval(left: string, right: string, heading: boolean): string {
  if (heading) {
    if (!right.trim()) return left.replace(/\n+$/, left.trim() ? '\n' : '');
    return left + right;
  }
  if (/\n\n$/.test(left) && right.startsWith('\n')) return left + right.replace(/^\n+/, '');
  return left + right;
}

/** Whether the document separates headings from the previous block with a blank line. */
const usesBlankLinesAroundHeadings = (text: string) => /\n\n#{1,6}[ \t]/.test(text);

/** Source range of a node's whole block: heading sections as-is, list items as full lines. */
function blockRange(text: string, node: OutlineNode): Range {
  if (node.kind === 'listItem') {
    return [lineStart(text, node.sectionRange[0]), lineEndIncl(text, node.sectionRange[1])];
  }
  return node.sectionRange;
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const LIST_LINE = /^(\s*)([-*+]|\d{1,9}[.)])(\s+|$)/;

interface ListInfo {
  indent: number;
  marker: string;
  /** Column where the item's content starts. */
  contentCol: number;
}

function listInfo(text: string, node: OutlineNode): ListInfo {
  const line = lineAt(text, lineStart(text, node.sectionRange[0]));
  const m = LIST_LINE.exec(line);
  if (!m) return { indent: 0, marker: '-', contentCol: 2 };
  const indent = m[1].length;
  const marker = m[2];
  // "-   text" with 5+ spaces means an indented code block in the content; CommonMark then uses 1 space.
  const spaces = m[3].length;
  const contentCol = spaces === 0 || spaces > 4 ? indent + marker.length + 1 : indent + marker.length + spaces;
  return { indent, marker, contentCol };
}

const bulletLike = (marker: string) => (/^[-*+]$/.test(marker) ? marker : '-');

function nextMarker(marker: string): string {
  const m = /^(\d+)([.)])$/.exec(marker);
  return m ? `${Number(m[1]) + 1}${m[2]}` : marker;
}

function sanitizeTitle(title: string): string {
  const one = title.replace(/\s+/g, ' ').trim();
  // A label starting like block syntax would turn into a heading/list/quote: escape it.
  return /^(#{1,6}|[>+*-]|\d{1,9}[.)])(\s|$)/.test(one) ? '\\' + one : one;
}

function finish(oldText: string, newText: string, focus: number): TreeOpResult {
  return { text: newText, edit: minimalEdit(oldText, newText), focus };
}

/** Smallest single replacement turning `a` into `b` (common prefix/suffix trimmed). */
export function minimalEdit(a: string, b: string): TextEdit {
  let start = 0;
  const max = Math.min(a.length, b.length);
  while (start < max && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  return { from: start, to: endA, insert: b.slice(start, endB) };
}

const splice = (text: string, from: number, to: number, insert: string) =>
  text.slice(0, from) + insert + text.slice(to);

function lineStart(text: string, offset: number): number {
  return text.lastIndexOf('\n', offset - 1) + 1;
}

/** Offset just after the newline that ends the line containing `offset - 1` (or the text end). */
function lineEndIncl(text: string, offset: number): number {
  const nl = text.indexOf('\n', Math.max(0, offset - 1));
  return nl < 0 ? text.length : nl + 1;
}

function lineAt(text: string, start: number): string {
  const nl = text.indexOf('\n', start);
  return text.slice(start, nl < 0 ? text.length : nl);
}

function lastLine(text: string): string {
  const body = text.endsWith('\n') ? text.slice(0, -1) : text;
  return body.slice(body.lastIndexOf('\n') + 1);
}

const leadingSpaces = (block: string) => block.length - block.trimStart().length;

function findById(root: OutlineNode, id: string): OutlineNode | undefined {
  return allNodes(root).find((n) => n.id === id);
}

function findParent(root: OutlineNode, id: string): OutlineNode | undefined {
  return allNodes(root).find((n) => n.children.some((c) => c.id === id));
}

function isDescendant(ancestor: OutlineNode, node: OutlineNode): boolean {
  return ancestor.children.some((c) => c === node || isDescendant(c, node));
}
