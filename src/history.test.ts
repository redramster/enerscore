import { describe, expect, it } from 'vitest';
import { History, pageToShow, type Command } from './history';
import { createScore, type Stroke } from './model';
import { layout } from './layout';

const stroke = (x: number): Stroke => ({ width: 0.6, points: [x, 0, x, 10] });

describe('History', () => {
  it('starts with nothing to undo or redo', () => {
    const h = new History();
    expect(h.canUndo).toBe(false);
    expect(h.canRedo).toBe(false);
    expect(h.undo(createScore('x'))).toBeNull();
    expect(h.redo(createScore('x'))).toBeNull();
  });

  it('undoes and redoes a stroke', () => {
    const score = createScore('x');
    const h = new History();
    const a = stroke(1);
    const b = stroke(2);
    h.exec(score, { type: 'addStroke', page: 0, stroke: a });
    h.exec(score, { type: 'addStroke', page: 0, stroke: b });
    expect(score.pages[0].strokes).toEqual([a, b]);

    h.undo(score);
    expect(score.pages[0].strokes).toEqual([a]);
    expect(h.canRedo).toBe(true);

    h.redo(score);
    expect(score.pages[0].strokes).toEqual([a, b]);
    expect(h.canRedo).toBe(false);
  });

  it('undoes and redoes an eraser drag as one step', () => {
    const score = createScore('x');
    const h = new History();
    const a = stroke(1);
    const left = stroke(2);
    const right = stroke(3);
    score.pages[0].strokes = [left, right];
    // The drag already changed the page. The history records what it did.
    h.record({ type: 'erase', page: 0, before: [a], after: [left, right] });

    h.undo(score);
    expect(score.pages[0].strokes).toEqual([a]);
    h.redo(score);
    expect(score.pages[0].strokes).toEqual([left, right]);
  });

  it('undoes and redoes an added page', () => {
    const score = createScore('x');
    const h = new History();
    h.exec(score, { type: 'addPage' });
    expect(score.pages).toHaveLength(2);
    h.undo(score);
    expect(score.pages).toHaveLength(1);
    h.redo(score);
    expect(score.pages).toHaveLength(2);
  });

  it('clears redo when a new action comes', () => {
    const score = createScore('x');
    const h = new History();
    h.exec(score, { type: 'addStroke', page: 0, stroke: stroke(1) });
    h.undo(score);
    expect(h.canRedo).toBe(true);
    h.exec(score, { type: 'addStroke', page: 0, stroke: stroke(2) });
    expect(h.canRedo).toBe(false);
  });

  it('undoes and redoes a rename', () => {
    const score = createScore('Old');
    const h = new History();
    h.exec(score, { type: 'rename', before: 'Old', after: 'New' });
    expect(score.name).toBe('New');
    h.undo(score);
    expect(score.name).toBe('Old');
    h.redo(score);
    expect(score.name).toBe('New');
  });

  it('discards the last command without a way to redo it', () => {
    const score = createScore('x');
    const h = new History();
    const a = stroke(1);
    const dot: Command = { type: 'addStroke', page: 0, stroke: stroke(2) };
    h.exec(score, { type: 'addStroke', page: 0, stroke: a });
    h.exec(score, dot);
    expect(h.discard(score, dot)).toBe(true);
    expect(score.pages[0].strokes).toEqual([a]);
    expect(h.canRedo).toBe(false);
    h.undo(score);
    expect(score.pages[0].strokes).toEqual([]);
  });

  it('discards nothing when the command is not the last action', () => {
    const score = createScore('x');
    const h = new History();
    const a = { type: 'addStroke' as const, page: 0, stroke: stroke(1) };
    const b = stroke(2);
    h.exec(score, a);
    h.exec(score, { type: 'addStroke', page: 0, stroke: b });
    expect(h.discard(score, a)).toBe(false);
    expect(score.pages[0].strokes).toEqual([a.stroke, b]);
  });

  it('adds, undoes and redoes a group of strokes as one action', () => {
    const score = createScore('x');
    const h = new History();
    const head = stroke(1);
    const dot = stroke(2);
    h.exec(score, { type: 'addStrokes', page: 0, strokes: [head, dot] });
    expect(score.pages[0].strokes).toEqual([head, dot]);
    h.undo(score);
    expect(score.pages[0].strokes).toEqual([]);
    h.redo(score);
    expect(score.pages[0].strokes).toEqual([head, dot]);
  });

  it('replaces the last command, so one undo removes the result', () => {
    const score = createScore('x');
    const h = new History();
    const a = stroke(1);
    h.exec(score, { type: 'addStroke', page: 0, stroke: a });
    const filled = { type: 'addStrokes' as const, page: 0, strokes: [stroke(2)] };
    h.exec(score, filled);
    const dotted = { type: 'addStrokes' as const, page: 0, strokes: [stroke(3), stroke(4)] };
    expect(h.replaceLast(score, filled, dotted)).toBe(true);
    expect(score.pages[0].strokes).toEqual([a, ...dotted.strokes]);
    h.undo(score);
    expect(score.pages[0].strokes).toEqual([a]);
    h.redo(score);
    expect(score.pages[0].strokes).toEqual([a, ...dotted.strokes]);
  });

  it('replaces nothing when the command is not the last action', () => {
    const score = createScore('x');
    const h = new History();
    const filled = { type: 'addStrokes' as const, page: 0, strokes: [stroke(2)] };
    h.exec(score, filled);
    h.exec(score, { type: 'addStroke', page: 0, stroke: stroke(5) });
    expect(h.replaceLast(score, filled, { type: 'addStrokes', page: 0, strokes: [stroke(3)] })).toBe(false);
    expect(score.pages[0].strokes).toEqual([filled.strokes[0], stroke(5)]);
  });

  it('forgets everything on clear', () => {
    const score = createScore('x');
    const h = new History();
    h.exec(score, { type: 'addStroke', page: 0, stroke: stroke(1) });
    h.clear();
    expect(h.canUndo).toBe(false);
  });
});

describe('pageToShow', () => {
  it('goes to the page that a stroke or an eraser drag changed', () => {
    const score = createScore('x');
    score.pages.push({ strokes: [] }, { strokes: [] });
    expect(pageToShow({ type: 'addStroke', page: 2, stroke: stroke(1) }, score, 0)).toBe(2);
    expect(pageToShow({ type: 'erase', page: 1, before: [], after: [] }, score, 0)).toBe(1);
  });

  it('stays on the current page after a rename', () => {
    const score = createScore('x');
    score.pages.push({ strokes: [] });
    expect(pageToShow({ type: 'rename', before: 'x', after: 'y' }, score, 1)).toBe(1);
  });

  it('goes to the new page after add page, and stays inside the score after its undo', () => {
    const score = createScore('x');
    score.pages.push({ strokes: [] });
    expect(pageToShow({ type: 'addPage' }, score, 0, 'redo')).toBe(1);
    score.pages.pop();
    expect(pageToShow({ type: 'addPage' }, score, 1, 'undo')).toBe(0);
  });
});

describe('removePage', () => {
  it('removes a page with its strokes, and undo puts it back in its place', () => {
    const score = createScore('x');
    const a = { strokes: [stroke(1)] };
    const b = { strokes: [stroke(2)] };
    const c = { strokes: [stroke(3)] };
    score.pages = [a, b, c];
    const h = new History();
    h.exec(score, { type: 'removePage', page: 1, removed: b });
    expect(score.pages).toEqual([a, c]);
    h.undo(score);
    expect(score.pages).toEqual([a, b, c]);
    expect(score.pages[1]).toBe(b);
    h.redo(score);
    expect(score.pages).toEqual([a, c]);
  });

  it('shows the page before the removed one, and the page itself after undo', () => {
    const score = createScore('x');
    score.pages.push({ strokes: [] });
    const c: Command = { type: 'removePage', page: 1, removed: { strokes: [] } };
    expect(pageToShow(c, score, 1, 'redo')).toBe(0);
    expect(pageToShow({ ...c, page: 0 }, score, 0, 'redo')).toBe(0);
    expect(pageToShow(c, score, 0, 'undo')).toBe(1);
  });
});

describe('replaceLastMany', () => {
  it('replaces the last actions with one, so one undo removes the result', () => {
    const score = createScore('x');
    const h = new History();
    const a: Command = { type: 'addStroke', page: 0, stroke: stroke(1) };
    const b: Command = { type: 'addStroke', page: 0, stroke: stroke(2) };
    const c: Command = { type: 'addStroke', page: 0, stroke: stroke(3) };
    h.exec(score, a);
    h.exec(score, b);
    h.exec(score, c);
    const chord: Command = { type: 'addStrokes', page: 0, strokes: [stroke(9)] };
    expect(h.replaceLastMany(score, [b, c], chord)).toBe(true);
    expect(score.pages[0].strokes).toEqual([stroke(1), stroke(9)]);
    h.undo(score);
    expect(score.pages[0].strokes).toEqual([stroke(1)]);
  });

  it('changes nothing when the actions are not the last ones', () => {
    const score = createScore('x');
    const h = new History();
    const a: Command = { type: 'addStroke', page: 0, stroke: stroke(1) };
    const b: Command = { type: 'addStroke', page: 0, stroke: stroke(2) };
    h.exec(score, a);
    h.exec(score, b);
    expect(h.replaceLastMany(score, [a], { type: 'addStrokes', page: 0, strokes: [] })).toBe(false);
    expect(score.pages[0].strokes).toHaveLength(2);
  });
});

describe('lineOptions', () => {
  it('sets the options of one line, and undo puts the old ones back', () => {
    const score = createScore('x');
    const h = new History();
    h.exec(score, { type: 'lineOptions', page: 0, line: 2, before: null, after: { bars: 3 } });
    expect(score.pages[0].lines).toEqual([null, null, { bars: 3 }]);
    h.undo(score);
    expect(score.pages[0].lines?.[2]).toBeNull();
    h.redo(score);
    expect(score.pages[0].lines?.[2]).toEqual({ bars: 3 });
    expect(pageToShow({ type: 'lineOptions', page: 0, line: 2, before: null, after: null }, score, 0)).toBe(0);
  });
});

describe('transpose', () => {
  it('swaps all pages, and undo and redo do not share arrays with later changes', () => {
    const score = createScore('x');
    const h = new History();
    const before = [{ strokes: [stroke(1)] }];
    const after = [{ strokes: [stroke(2)], lines: [{ key: 2 }] }];
    score.pages = [{ strokes: [stroke(1)] }];
    h.exec(score, { type: 'transpose', before, after });
    expect(score.pages).toEqual(after);
    score.pages[0].strokes.push(stroke(3));   // a later change must not reach the kept pages
    h.undo(score);
    expect(score.pages).toEqual(before);
    h.redo(score);
    expect(score.pages).toEqual(after);
  });
});

describe('a new page', () => {
  it('keeps the key of the last line', () => {
    const s = createScore('Song');
    const count = layout(s, 0).systems.length;
    s.pages[0].lines = Array.from({ length: count }, (_, i) => ({ key: i === count - 1 ? -2 : 3 }));
    new History().exec(s, { type: 'addPage' });
    expect(s.pages[1].lines?.every(l => l?.key === -2)).toBe(true);
    const plain = createScore('Song');
    new History().exec(plain, { type: 'addPage' });
    expect(plain.pages[1]).toEqual({ strokes: [] });
  });
});

describe('typed texts', () => {
  it('undoes and redoes a change to the texts of a page', () => {
    const score = createScore('T');
    const history = new History();
    const text = { x: 1, y: 2, size: 5, text: 'A' };
    history.exec(score, { type: 'texts', page: 0, before: [], after: [text] });
    expect(score.pages[0].texts).toEqual([text]);
    history.undo(score);
    expect(score.pages[0].texts).toBeUndefined();
    history.redo(score);
    expect(score.pages[0].texts).toEqual([text]);
  });
});
