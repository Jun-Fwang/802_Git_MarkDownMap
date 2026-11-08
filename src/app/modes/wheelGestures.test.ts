import { describe, expect, it, vi } from 'vitest';
import { handleWheel, looksLikeTouchpad, pinchFactor, WheelClassifier, type WheelLike } from './wheelGestures';

const wheel = (over: Partial<WheelLike> = {}): WheelLike => ({
  deltaX: 0,
  deltaY: 0,
  deltaMode: 0,
  ctrlKey: false,
  timeStamp: 0,
  ...over,
});

describe('looksLikeTouchpad', () => {
  it('treats mouse-wheel notches as a wheel', () => {
    expect(looksLikeTouchpad(wheel({ deltaY: 100, wheelDeltaY: -120 }))).toBe(false);
    expect(looksLikeTouchpad(wheel({ deltaY: -125, wheelDeltaY: 120 }))).toBe(false); // 125% display scale
    expect(looksLikeTouchpad(wheel({ deltaY: 300, wheelDeltaY: -360 }))).toBe(false); // fast spin
    expect(looksLikeTouchpad(wheel({ deltaY: 3, deltaMode: 1 }))).toBe(false); // line units
    expect(looksLikeTouchpad(wheel({ deltaY: 100 }))).toBe(false); // no legacy field
  });

  it('treats small, fractional or sideways deltas as a touchpad', () => {
    expect(looksLikeTouchpad(wheel({ deltaY: 7, wheelDeltaY: -21 }))).toBe(true);
    expect(looksLikeTouchpad(wheel({ deltaY: 4.5 }))).toBe(true);
    expect(looksLikeTouchpad(wheel({ deltaY: 12 }))).toBe(true);
    expect(looksLikeTouchpad(wheel({ deltaX: 6 }))).toBe(true);
  });
});

describe('WheelClassifier', () => {
  it('a pinch arrives as Ctrl+wheel', () => {
    expect(new WheelClassifier().classify(wheel({ deltaY: 3.2, ctrlKey: true }))).toBe('pinch');
  });

  it('keeps a touchpad gesture a pan even if one event looks like a notch', () => {
    const c = new WheelClassifier();
    expect(c.classify(wheel({ deltaY: 8, wheelDeltaY: -24, timeStamp: 0 }))).toBe('pan');
    expect(c.classify(wheel({ deltaY: 100, wheelDeltaY: -120, timeStamp: 16 }))).toBe('pan');
    // After the fingers stop, a mouse notch is a notch again.
    expect(c.classify(wheel({ deltaY: 100, wheelDeltaY: -120, timeStamp: 1000 }))).toBe('notch');
  });
});

describe('pinchFactor', () => {
  it('spreading the fingers (negative delta) zooms in, pinching zooms out, proportionally', () => {
    expect(pinchFactor(-5)).toBeGreaterThan(1);
    expect(pinchFactor(5)).toBeLessThan(1);
    expect(pinchFactor(-10)).toBeGreaterThan(pinchFactor(-5));
    expect(pinchFactor(-1000)).toBeCloseTo(Math.exp(0.25)); // one Ctrl+wheel notch is capped
  });
});

describe('handleWheel', () => {
  const setup = () => {
    const view = { scale: 1, translateXY: vi.fn(), setScale: vi.fn(), enlarge: vi.fn(), narrow: vi.fn() };
    const target = { view, toPos: (x: number, y: number) => ({ x: x - 10, y: y - 20 }), minScale: 0.2, maxScale: 4, pageHeight: 600 };
    return { view, target, classifier: new WheelClassifier() };
  };
  const event = (over: Partial<WheelEvent>) =>
    ({ deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false, metaKey: false, clientX: 110, clientY: 220, timeStamp: 0, ...over }) as WheelEvent;

  it('two fingers pan the canvas with the content following the fingers', () => {
    const { view, target, classifier } = setup();
    expect(handleWheel(target, classifier, event({ deltaX: 12, deltaY: -30.5 }))).toBe('pan');
    expect(view.translateXY).toHaveBeenCalledWith(-12, 30.5);
    expect(view.setScale).not.toHaveBeenCalled();
  });

  it('a pinch zooms around the fingers', () => {
    const { view, target, classifier } = setup();
    expect(handleWheel(target, classifier, event({ deltaY: -8, ctrlKey: true }))).toBe('pinch');
    expect(view.setScale).toHaveBeenCalledWith(Math.exp(0.08), 100, 200);
    expect(view.translateXY).not.toHaveBeenCalled();
  });

  it('a pinch stops at the zoom limits', () => {
    const { view, target, classifier } = setup();
    view.scale = 4;
    handleWheel(target, classifier, event({ deltaY: -20, ctrlKey: true }));
    expect(view.setScale).not.toHaveBeenCalled();
  });

  it('the mouse wheel zooms around the pointer, wheel up = in', () => {
    const { view, target, classifier } = setup();
    expect(handleWheel(target, classifier, event({ deltaY: -100, wheelDeltaY: 120 } as Partial<WheelEvent>))).toBe('notch');
    expect(view.enlarge).toHaveBeenCalledWith(100, 200, false);
    handleWheel(target, classifier, event({ deltaY: 100, wheelDeltaY: -120, timeStamp: 1000 } as Partial<WheelEvent>));
    expect(view.narrow).toHaveBeenCalledWith(100, 200, false);
  });
});
