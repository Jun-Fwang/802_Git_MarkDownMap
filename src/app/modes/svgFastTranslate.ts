import { Element, Matrix } from '@svgdotjs/svg.js';

/**
 * svg.js' `translate(x, y)` goes through `transform()`, which first measures the
 * element's bounding box to find a transform origin. For a plain translation the
 * origin cancels out, but the measurement forces a layout — and simple-mind-map
 * translates every node on every redraw: ~1 s per edit on a 1,000-node map
 * (PRD §6). A translation is just `e += x, f += y` on the current matrix.
 *
 * Must be the same svg.js instance simple-mind-map uses (pinned to its version).
 */
const proto = Element.prototype as unknown as { translate: (this: Element, x: number, y: number) => Element };
proto.translate = function (x, y) {
  const m = new Matrix(this);
  m.e += x || 0;
  m.f += y || 0;
  return this.attr('transform', m.toString());
};
