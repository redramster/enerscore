import { describe, expect, it } from 'vitest';
import { InputPolicy } from './input';

const PALM_MS = 500;

describe('InputPolicy: who draws', () => {
  it.each(['pen', 'touch', 'mouse'] as const)('lets a %s draw', kind => {
    const p = new InputPolicy(PALM_MS);
    expect(p.down(1, kind, 0)).toEqual(['startDraw']);
    expect(p.role(1)).toBe('draw');
    expect(p.up(1, kind, 10)).toEqual(['commitDraw']);
    expect(p.role(1)).toBe('none');
  });

  it('ignores a second mouse or pen while one draws', () => {
    const p = new InputPolicy(PALM_MS);
    p.down(1, 'mouse', 0);
    expect(p.down(2, 'pen', 1)).toEqual([]);
    expect(p.role(2)).toBe('none');
    expect(p.up(2, 'pen', 2)).toEqual([]);
    expect(p.role(1)).toBe('draw');
  });

  it('leaves no mark when the system cancels a touch', () => {
    const p = new InputPolicy(PALM_MS);
    p.down(1, 'touch', 0);
    expect(p.up(1, 'touch', 10, true)).toEqual(['cancelDraw']);
  });

  it('keeps the stroke when the system cancels a pen', () => {
    const p = new InputPolicy(PALM_MS);
    p.down(1, 'pen', 0);
    expect(p.up(1, 'pen', 10, true)).toEqual(['commitDraw']);
  });
});

describe('InputPolicy: palm rejection', () => {
  it('ignores touch while the pen is down', () => {
    const p = new InputPolicy(PALM_MS);
    p.down(1, 'pen', 0);
    expect(p.down(2, 'touch', 5)).toEqual([]);
    expect(p.role(2)).toBe('none');
    expect(p.up(2, 'touch', 6)).toEqual([]);
  });

  it('ignores touch for 500 ms after the pen lifts, and accepts it after that', () => {
    const p = new InputPolicy(PALM_MS);
    p.down(1, 'pen', 0);
    p.up(1, 'pen', 1000);
    expect(p.down(2, 'touch', 1499)).toEqual([]);
    expect(p.down(3, 'touch', 1500)).toEqual(['startDraw']);
  });

  it('cancels a touch stroke when the pen lands, and the pen draws', () => {
    const p = new InputPolicy(PALM_MS);
    p.down(1, 'touch', 0);                       // the palm lands first
    expect(p.down(2, 'pen', 10)).toEqual(['cancelDraw', 'startDraw']);
    expect(p.role(1)).toBe('none');
    expect(p.role(2)).toBe('draw');
    expect(p.up(1, 'touch', 20)).toEqual([]);    // the palm lifts: nothing happens
  });

  it('ends a zoom when the pen lands, and does not count the palm as a finger later', () => {
    const p = new InputPolicy(PALM_MS);
    p.down(1, 'touch', 0);
    p.down(2, 'touch', 1);                       // palm and finger: a zoom starts
    expect(p.down(3, 'pen', 10)).toEqual(['endGesture', 'startDraw']);
    p.up(3, 'pen', 100);
    // The palm (1, 2) is still on the screen. A new finger after the palm time draws.
    expect(p.down(4, 'touch', 700)).toEqual(['startDraw']);
  });
});

describe('InputPolicy: gestures', () => {
  it('zooms with two fingers and removes the mark of the first finger', () => {
    const p = new InputPolicy(PALM_MS);
    expect(p.down(1, 'touch', 0)).toEqual(['startDraw']);
    expect(p.down(2, 'touch', 5)).toEqual(['cancelDraw', 'startZoom']);
    expect(p.gesture).toBe('zoom');
    expect(p.role(1)).toBe('gesture');
    expect(p.role(2)).toBe('gesture');
    expect(p.touchIds()).toEqual([1, 2]);
  });

  it('moves the page with three fingers', () => {
    const p = new InputPolicy(PALM_MS);
    p.down(1, 'touch', 0);
    p.down(2, 'touch', 1);
    expect(p.down(3, 'touch', 2)).toEqual(['startMove']);
    expect(p.gesture).toBe('move');
  });

  it('stops the gesture when one finger lifts, and the fingers that remain do not draw', () => {
    const p = new InputPolicy(PALM_MS);
    p.down(1, 'touch', 0);
    p.down(2, 'touch', 1);
    expect(p.up(2, 'touch', 50)).toEqual(['stopGesture']);
    expect(p.gesture).toBe('idle');
    expect(p.role(1)).toBe('gesture');
    expect(p.up(1, 'touch', 60)).toEqual(['endGesture']);
    expect(p.gesture).toBeNull();
    expect(p.down(3, 'touch', 70)).toEqual(['startDraw']);
  });

  it('starts a new zoom when a second finger comes back', () => {
    const p = new InputPolicy(PALM_MS);
    p.down(1, 'touch', 0);
    p.down(2, 'touch', 1);
    p.up(2, 'touch', 50);
    expect(p.down(3, 'touch', 60)).toEqual(['startZoom']);
  });

  it('does not let a mouse draw during a gesture', () => {
    const p = new InputPolicy(PALM_MS);
    p.down(1, 'touch', 0);
    p.down(2, 'touch', 1);
    expect(p.down(9, 'mouse', 2)).toEqual([]);
  });
});

describe('InputPolicy: reset', () => {
  it('keeps a stroke in progress and ends a gesture', () => {
    const a = new InputPolicy(PALM_MS);
    a.down(1, 'pen', 0);
    expect(a.reset()).toEqual(['commitDraw']);
    expect(a.down(2, 'touch', 1)).toEqual(['startDraw']);

    const b = new InputPolicy(PALM_MS);
    b.down(1, 'touch', 0);
    b.down(2, 'touch', 1);
    expect(b.reset()).toEqual(['endGesture']);
    expect(b.gesture).toBeNull();
  });
});
