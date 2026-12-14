import { describe, expect, it } from 'vitest';
import { keepOnScreen } from './floating';

describe('keepOnScreen', () => {
  const size = { w: 300, h: 52 };
  const view = { w: 1000, h: 800 };

  it('leaves a box that is on screen where it is', () => {
    expect(keepOnScreen({ x: 200, y: 400 }, size, view)).toEqual({ x: 200, y: 400 });
  });

  it('pulls a box back inside every edge', () => {
    expect(keepOnScreen({ x: -50, y: -10 }, size, view)).toEqual({ x: 8, y: 8 });
    expect(keepOnScreen({ x: 900, y: 790 }, size, view)).toEqual({ x: 692, y: 740 });
  });

  it('keeps the box at the margin when the screen is smaller than the box', () => {
    expect(keepOnScreen({ x: 50, y: 50 }, size, { w: 200, h: 40 })).toEqual({ x: 8, y: 8 });
  });
});
