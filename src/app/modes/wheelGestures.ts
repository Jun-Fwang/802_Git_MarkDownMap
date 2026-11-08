/**
 * Mind-map wheel input (PRD M-13):
 *   - mouse wheel                       → zoom around the pointer, one step per notch
 *   - touchpad two-finger move          → pan the canvas
 *   - touchpad pinch (or Ctrl + wheel)  → zoom around the fingers, smoothly
 *
 * Browsers deliver all three as `wheel` events. A pinch arrives with ctrlKey set
 * (Chromium/WebView2 synthesizes it); a mouse notch and a two-finger move are
 * told apart by their deltas, and a gesture keeps its kind for a short while so
 * a touchpad stream is not split by one value that happens to look like a notch.
 */

export type WheelKind = 'pinch' | 'pan' | 'notch';

/** The part of a WheelEvent the classifier looks at. */
export interface WheelLike {
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  ctrlKey: boolean;
  metaKey?: boolean;
  /** Legacy Chromium field: ±120 per mouse-wheel notch. */
  wheelDeltaY?: number;
  timeStamp: number;
}

/** Events closer together than this belong to the same gesture. */
const GESTURE_GAP_MS = 250;

export class WheelClassifier {
  private lastKind: WheelKind | null = null;
  private lastTime = -Infinity;

  classify(e: WheelLike): WheelKind {
    const kind = this.classifyOne(e);
    this.lastKind = kind;
    this.lastTime = e.timeStamp;
    return kind;
  }

  private classifyOne(e: WheelLike): WheelKind {
    if (e.ctrlKey || e.metaKey) return 'pinch';
    const continuing = e.timeStamp - this.lastTime < GESTURE_GAP_MS;
    // A touchpad stream stays a pan until the fingers stop.
    if (continuing && this.lastKind === 'pan') return 'pan';
    return looksLikeTouchpad(e) ? 'pan' : 'notch';
  }
}

export function looksLikeTouchpad(e: WheelLike): boolean {
  // Line / page units only come from wheels.
  if (e.deltaMode !== 0) return false;
  // Sideways movement: a touchpad (or a tilt wheel, which pans fine too).
  if (e.deltaX !== 0) return true;
  if (e.deltaY === 0) return false;
  // Mouse notches are whole multiples of 120 in the legacy field...
  if (typeof e.wheelDeltaY === 'number' && e.wheelDeltaY !== 0) return e.wheelDeltaY % 120 !== 0;
  // ...and large whole pixel steps otherwise; touchpads send small or fractional ones.
  return !Number.isInteger(e.deltaY) || Math.abs(e.deltaY) < 50;
}

/** Pixels for a wheel delta in any deltaMode. */
export function deltaPixels(delta: number, deltaMode: number, pageSize: number): number {
  if (deltaMode === 1) return delta * 16; // lines
  if (deltaMode === 2) return delta * pageSize; // pages
  return delta;
}

/**
 * Zoom factor for a pinch / Ctrl+wheel delta: proportional to how far the fingers
 * moved (smooth on a touchpad); one Ctrl+wheel notch is capped to ~1.3x.
 */
export function pinchFactor(deltaY: number): number {
  const d = Math.max(-25, Math.min(25, deltaY));
  return Math.exp(-d * 0.01);
}

/** The bits of the library's view used here. */
export interface MindMapViewLike {
  scale: number;
  translateXY(x: number, y: number): void;
  setScale(scale: number, cx: number, cy: number): void;
  enlarge(cx: number, cy: number, isTouchPad: boolean): void;
  narrow(cx: number, cy: number, isTouchPad: boolean): void;
}

export interface WheelTarget {
  view: MindMapViewLike;
  /** Client → canvas coordinates (the library's toPos). */
  toPos(clientX: number, clientY: number): { x: number; y: number };
  minScale: number;
  maxScale: number;
  pageHeight: number;
}

/** Applies one wheel event to the map; returns what it was taken for. */
export function handleWheel(target: WheelTarget, classifier: WheelClassifier, e: WheelEvent): WheelKind {
  const kind = classifier.classify(e);
  const { view } = target;
  const dx = deltaPixels(e.deltaX, e.deltaMode, target.pageHeight);
  const dy = deltaPixels(e.deltaY, e.deltaMode, target.pageHeight);
  const at = target.toPos(e.clientX, e.clientY);
  if (kind === 'pan') {
    // Content follows the fingers like a scrolled page.
    view.translateXY(-dx, -dy);
  } else if (kind === 'pinch') {
    const scale = Math.min(target.maxScale, Math.max(target.minScale, view.scale * pinchFactor(dy)));
    if (scale !== view.scale) view.setScale(scale, at.x, at.y);
  } else if (dy < 0) {
    view.enlarge(at.x, at.y, false); // wheel up = zoom in
  } else if (dy > 0) {
    view.narrow(at.x, at.y, false);
  }
  return kind;
}
