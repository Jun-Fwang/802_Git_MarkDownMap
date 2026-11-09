/**
 * Mind-map themes (PRD M-10) and the per-node style palette. A theme is an app
 * preference (localStorage); per-node styles live in the markdown (PRD D-9).
 */
import type { NodeShape, NodeStyle } from '../../core/outline/nodeStyle';

export const MIND_MAP_THEMES = [
  ['default', '기본'],
  ['colorful', '컬러풀'],
  ['minimal', '미니멀'],
] as const;
export type MindMapThemeName = (typeof MIND_MAP_THEMES)[number][0];

const THEME_KEY = 'markdownmap.mindmapTheme';

export function readMindMapTheme(): MindMapThemeName {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return MIND_MAP_THEMES.some(([v]) => v === saved) ? (saved as MindMapThemeName) : 'default';
  } catch {
    return 'default';
  }
}

export function saveMindMapTheme(name: MindMapThemeName) {
  try {
    localStorage.setItem(THEME_KEY, name);
  } catch {
    // Not persisted; fine.
  }
}

/** Node fill colors offered in the palette: light tones that keep dark text readable in both app themes. */
export const NODE_COLORS = [
  ['#f28b82', '빨강'],
  ['#fbbc04', '주황'],
  ['#fff475', '노랑'],
  ['#ccff90', '초록'],
  ['#a7ffeb', '청록'],
  ['#aecbfa', '파랑'],
  ['#d7aefb', '보라'],
  ['#e6c9a8', '갈색'],
] as const;

export const NODE_SHAPES: readonly (readonly [NodeShape, string])[] = [
  ['rect', '사각형'],
  ['round', '둥근 사각형'],
  ['pill', '알약'],
];

/** Text color on a colored node (all palette colors are light). */
export const ON_COLOR_TEXT = '#1f2328';

/** First-level branch colors of the colorful theme. */
const BRANCH_COLORS = {
  light: ['#e8590c', '#1c7ed6', '#2f9e44', '#ae3ec9', '#f08c00', '#0c8599', '#d6336c', '#5c940d'],
  dark: ['#ff8a4c', '#4dabf7', '#51cf66', '#da77f2', '#fcc419', '#3bc9db', '#f783ac', '#a9e34b'],
};

export const mindMapAccent = (dark: boolean) => (dark ? '#6ea8ff' : '#2f6feb');

/** Library theme config for a theme in the app's light/dark palette (node text colors come from CSS). */
export function mindMapThemeConfig(name: MindMapThemeName, dark: boolean) {
  const line = dark ? '#5b6370' : '#b8c0cc';
  const accent = mindMapAccent(dark);
  const base = {
    backgroundColor: 'transparent',
    lineColor: line,
    lineWidth: 1.5,
    lineStyle: 'curve',
    paddingX: 12,
    paddingY: 6,
    nodeUseLineStyle: false,
    root: { fillColor: accent, borderColor: accent, borderWidth: 0, borderRadius: 8, shape: 'rectangle' },
    second: {
      fillColor: dark ? '#26282c' : '#ffffff',
      borderColor: line,
      borderWidth: 1,
      borderRadius: 6,
      shape: 'rectangle',
      marginX: 80,
      marginY: 30,
    },
    node: {
      fillColor: 'transparent',
      borderColor: 'transparent',
      borderWidth: 1,
      borderRadius: 4,
      shape: 'rectangle',
      marginX: 40,
      marginY: 4,
    },
  };
  if (name === 'colorful') {
    // Branch colors are set per node (branchStyle); thicker lines carry them.
    return {
      ...base,
      lineWidth: 2.5,
      root: { ...base.root, fillColor: dark ? '#e9ecef' : '#343a40', borderColor: 'transparent', borderRadius: 10 },
      second: { ...base.second, borderWidth: 2, borderRadius: 14 },
    };
  }
  if (name === 'minimal') {
    // Underlined topics on straight lines, no boxes.
    const ink = dark ? '#8b949e' : '#57606a';
    return {
      ...base,
      lineColor: ink,
      lineWidth: 1,
      lineStyle: 'straight',
      nodeUseLineStyle: true,
      root: { ...base.root, fillColor: 'transparent', borderColor: ink, borderWidth: 1.5, borderRadius: 4 },
      second: { ...base.second, fillColor: 'transparent', borderColor: ink, borderWidth: 0 },
      node: { ...base.node, borderColor: ink, borderWidth: 0 },
    };
  }
  return base;
}

/** Library node-data fields for the colorful theme: branch `index` (first-level child order) and depth. */
export function branchStyle(name: MindMapThemeName, dark: boolean, index: number, level: number) {
  if (name !== 'colorful' || index < 0) return {};
  const palette = BRANCH_COLORS[dark ? 'dark' : 'light'];
  const color = palette[index % palette.length];
  return level === 1 ? { lineColor: color, borderColor: color } : { lineColor: color };
}

/** Library node-data fields for a node's own style (overrides the theme). */
export function nodeStyleData(style: NodeStyle | null) {
  if (!style) return {};
  const data: Record<string, string | number> = {};
  if (style.bg) {
    data.fillColor = style.bg;
    data.borderColor = style.bg;
  }
  // A shape needs an outline to show on a node without a fill.
  if (style.shape && !style.bg) Object.assign(data, { borderColor: '#8b949e', borderWidth: 1 });
  if (style.shape === 'rect') Object.assign(data, { shape: 'rectangle', borderRadius: 0 });
  if (style.shape === 'round') Object.assign(data, { shape: 'rectangle', borderRadius: 8 });
  if (style.shape === 'pill') Object.assign(data, { shape: 'roundedRectangle' });
  return data;
}
