import { describe, expect, it } from 'vitest';
import { applyBold, toggleBold } from './bold';

const run = (text: string, from: number, to: number) => {
  const e = toggleBold(text, from, to);
  const out = applyBold(text, e);
  return { out, sel: out.slice(e.selFrom, e.selTo) };
};

describe('toggleBold', () => {
  it('wraps the selection', () => {
    expect(run('사과 배', 3, 4)).toEqual({ out: '사과 **배**', sel: '배' });
  });

  it('unwraps a selection between the marks', () => {
    expect(run('사과 **배**', 5, 6)).toEqual({ out: '사과 배', sel: '배' });
  });

  it('unwraps a selection that includes the marks', () => {
    expect(run('사과 **배**', 3, 8)).toEqual({ out: '사과 배', sel: '배' });
  });

  it('puts the caret between new marks when nothing is selected', () => {
    const e = toggleBold('ab', 1, 1);
    expect(applyBold('ab', e)).toBe('a****b');
    expect([e.selFrom, e.selTo]).toEqual([3, 3]);
  });
});
