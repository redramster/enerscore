import { describe, expect, it } from 'vitest';
import { layout, STAVE_SPACE } from './layout';
import { createScore } from './model';
import { drawInkLayer, drawPage, drawStaffLayer, INK_COLOR, type DrawContext, type TextPainter } from './render';
import { TEXT_BASELINE, TEXT_LINE } from './texts';
import type { TextLayout } from './layout';

type Call = { op: string; args: number[]; lineWidth: number };

/** A drawing context that records the calls. Tests check what is drawn, not how it looks. */
function fakeContext() {
  const calls: Call[] = [];
  const ctx = {
    lineWidth: 1, strokeStyle: '', fillStyle: '', lineCap: 'butt', lineJoin: 'miter',
  } as unknown as DrawContext;
  for (const op of ['beginPath', 'closePath', 'moveTo', 'lineTo', 'quadraticCurveTo', 'bezierCurveTo', 'arc', 'stroke', 'fill'] as const) {
    (ctx as any)[op] = (...args: number[]) => calls.push({ op, args, lineWidth: ctx.lineWidth });
  }
  const texts: TextLayout[] = [];
  const text: TextPainter = t => texts.push(t);
  const count = (op: string) => calls.filter(c => c.op === op).length;
  return { ctx, calls, texts, text, count };
}

/** The horizontal lines that were drawn, as [y, x0, x1]. */
function horizontalLines(calls: Call[]): number[][] {
  const out: number[][] = [];
  for (let i = 1; i < calls.length; i++) {
    const a = calls[i - 1];
    const b = calls[i];
    if (a.op === 'moveTo' && b.op === 'lineTo' && a.args[1] === b.args[1]) out.push([a.args[1], a.args[0], b.args[0]]);
  }
  return out;
}

describe('drawStaffLayer', () => {
  it('draws five lines for each stave, from the left end to the right end', () => {
    const score = createScore('x');
    const f = fakeContext();
    drawStaffLayer(f.ctx, score, 0, f.text);
    const L = layout(score, 0);
    const lines = horizontalLines(f.calls);
    expect(lines).toHaveLength(L.systems.length * 5);
    const first = L.systems[0];
    expect(lines.slice(0, 5)).toEqual([0, 1, 2, 3, 4].map(i => [first.top + i * STAVE_SPACE, first.x0, first.x1]));
  });

  it('draws ten lines for each piano system', () => {
    const score = createScore('x', 'piano');
    const f = fakeContext();
    drawStaffLayer(f.ctx, score, 0, f.text);
    expect(horizontalLines(f.calls)).toHaveLength(layout(score, 0).systems.length * 10);
  });

  it('draws the bar lines through the whole system', () => {
    const score = createScore('x', 'piano', 4);
    const f = fakeContext();
    drawStaffLayer(f.ctx, score, 0, f.text);
    const sys = layout(score, 0).systems[0];
    for (const x of sys.barXs) {
      const i = f.calls.findIndex(c => c.op === 'moveTo' && c.args[0] === x && c.args[1] < sys.top + 1);
      expect(i).toBeGreaterThanOrEqual(0);
      const end = f.calls[i + 1];
      expect(end.op).toBe('lineTo');
      expect(end.args[0]).toBe(x);
      expect(end.args[1]).toBeGreaterThanOrEqual(sys.bottom);
    }
  });

  it('writes the title on page 1, and no page number while the score has one page', () => {
    const score = createScore('Prelude');
    const f = fakeContext();
    drawStaffLayer(f.ctx, score, 0, f.text);
    expect(f.texts.map(t => t.text)).toEqual(['Prelude']);
  });

  it('writes page numbers when the score has more than one page', () => {
    const score = createScore('Prelude');
    score.pages.push({ strokes: [] });
    const f = fakeContext();
    drawStaffLayer(f.ctx, score, 1, f.text);
    expect(f.texts.map(t => t.text)).toEqual(['2']);
  });

  it('fills one clef outline for each stave, and a brace for each piano system', () => {
    const single = fakeContext();
    const s1 = createScore('x');
    drawStaffLayer(single.ctx, s1, 0, single.text);
    expect(single.count('fill')).toBe(layout(s1, 0).systems.length);

    const piano = fakeContext();
    const s2 = createScore('x', 'piano');
    drawStaffLayer(piano.ctx, s2, 0, piano.text);
    expect(piano.count('fill')).toBe(layout(s2, 0).systems.length * 3);
  });

  it('puts the G clef around its stave and the F clef inside its stave', () => {
    const score = createScore('x', 'piano');
    const f = fakeContext();
    drawStaffLayer(f.ctx, score, 0, f.text);
    const sys = layout(score, 0).systems[0];
    const ys = (from: number, to: number) => f.calls.slice(from, to).filter(c => c.op === 'bezierCurveTo' || c.op === 'lineTo' || c.op === 'moveTo').map(c => c.args.at(-1)!);
    const fills = f.calls.map((c, i) => (c.op === 'fill' ? i : -1)).filter(i => i >= 0);
    const begins = (fillIndex: number) => f.calls.slice(0, fillIndex).map(c => c.op).lastIndexOf('beginPath');
    // Fill order in a piano system: brace, G clef, F clef.
    const g = ys(begins(fills[1]), fills[1]);
    const fc = ys(begins(fills[2]), fills[2]);
    const [gStave, fStave] = sys.staves;
    expect(Math.min(...g)).toBeLessThan(gStave.top);                       // rises above the stave
    expect(Math.max(...g)).toBeGreaterThan(gStave.top + 4 * STAVE_SPACE);  // hangs below it
    expect(Math.min(...fc)).toBeGreaterThan(fStave.top - STAVE_SPACE);
    expect(Math.max(...fc)).toBeLessThan(fStave.top + 4 * STAVE_SPACE);
  });
});

describe('drawInkLayer', () => {
  it('draws a dot for a stroke of one point', () => {
    const score = createScore('x');
    score.pages[0].strokes.push({ width: 1, points: [10, 20] });
    const f = fakeContext();
    drawInkLayer(f.ctx, score, 0, () => {});
    expect(f.calls.find(c => c.op === 'arc')!.args.slice(0, 3)).toEqual([10, 20, 0.5]);
    expect(f.count('fill')).toBe(1);
    expect(f.count('stroke')).toBe(0);
  });

  it('draws a stroke from its first point to its last, with its own width', () => {
    const score = createScore('x');
    score.pages[0].strokes.push({ width: 0.35, points: [0, 0, 10, 5, 20, 0, 30, 5] });
    const f = fakeContext();
    drawInkLayer(f.ctx, score, 0, () => {});
    const path = f.calls.filter(c => c.op !== 'beginPath');
    expect(path[0]).toMatchObject({ op: 'moveTo', args: [0, 0] });
    expect(path.at(-2)).toMatchObject({ op: 'lineTo', args: [30, 5] });
    expect(path.at(-1)).toMatchObject({ op: 'stroke', lineWidth: 0.35 });
    expect(f.count('quadraticCurveTo')).toBe(2);
  });

  it('draws only the strokes of the page that is asked for', () => {
    const score = createScore('x');
    score.pages[0].strokes.push({ width: 1, points: [0, 0, 1, 1] });
    score.pages.push({ strokes: [] });
    const f = fakeContext();
    drawInkLayer(f.ctx, score, 1, () => {});
    expect(f.calls).toEqual([]);
  });
});

describe('typed texts', () => {
  it('draws each line of a text from its left end, one line height apart, in the ink colour', () => {
    const score = createScore('x');
    score.pages[0].texts = [{ x: 10, y: 20, size: 4, text: 'Rit.\nmolto' }];
    const lines: TextLayout[] = [];
    drawInkLayer(fakeContext().ctx, score, 0, t => lines.push(t));
    expect(lines.map(l => [l.text, l.x, l.y, l.align, l.color])).toEqual([
      ['Rit.', 10, 20 + TEXT_BASELINE * 4, 'left', INK_COLOR],
      ['molto', 10, 20 + (TEXT_BASELINE + TEXT_LINE) * 4, 'left', INK_COLOR],
    ]);
  });
});

describe('drawPage', () => {
  it('draws the staves and then the strokes', () => {
    const score = createScore('x');
    score.pages[0].strokes.push({ width: 1, points: [0, 0, 1, 1] });
    const staffOnly = fakeContext();
    drawStaffLayer(staffOnly.ctx, score, 0, staffOnly.text);
    const both = fakeContext();
    drawPage(both.ctx, score, 0, both.text);
    expect(both.calls.length).toBeGreaterThan(staffOnly.calls.length);
    expect(both.calls.slice(0, staffOnly.calls.length)).toEqual(staffOnly.calls);
  });
});
