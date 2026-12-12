import { describe, expect, it } from 'vitest';
import { isDoubleTap, isTap } from './tap';

describe('isTap', () => {
  it('is a short press that does not move', () => {
    expect(isTap(120, 0.4)).toBe(true);
  });

  it('is not a long press', () => {
    expect(isTap(600, 0)).toBe(false);
  });

  it('is not a press that moves, which is a stroke', () => {
    expect(isTap(120, 5)).toBe(false);
  });
});

describe('isDoubleTap', () => {
  const first = { time: 1000, x: 100, y: 25 };

  it('is a second tap soon after the first, at the same place', () => {
    expect(isDoubleTap(first, { time: 1250, x: 102, y: 26 })).toBe(true);
  });

  it('is not a tap without a first one', () => {
    expect(isDoubleTap(null, { time: 1250, x: 100, y: 25 })).toBe(false);
  });

  it('is not a second tap that comes late', () => {
    expect(isDoubleTap(first, { time: 1700, x: 100, y: 25 })).toBe(false);
  });

  it('is not a second tap at another place', () => {
    expect(isDoubleTap(first, { time: 1250, x: 140, y: 25 })).toBe(false);
  });
});
