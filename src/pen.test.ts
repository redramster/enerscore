import { describe, expect, it } from 'vitest';
import { createPdfScore, createScore, type Stroke } from './model';
import { penDot, penStroke } from './pen';
import { recognizeSign } from './signs';
import drawn from './signs.drawn.json';

// A flat drawn by hand: on a score it becomes a printed flat.
const box: Stroke = (drawn as { drawn: string; stroke: Stroke }[]).find(d => d.drawn === 'flat')!.stroke;

describe('the pen', () => {
  it('turns a matching shape into its sign on a score', () => {
    expect(recognizeSign(box)).not.toBeNull();
    const c = penStroke(createScore('S'), 0, box);
    expect(c.type).toBe('addStrokes');
  });

  it('keeps every stroke as drawn on a PDF', () => {
    expect(penStroke(createPdfScore('P', 'f', 2), 1, box)).toEqual({ type: 'addStroke', page: 1, stroke: box });
  });

  it('leaves a dot of the pen width for a tap on a PDF', () => {
    expect(penDot(0, 50, 60, 0.6)).toEqual({ type: 'addStroke', page: 0, stroke: { width: 0.6, points: [50, 60] } });
  });
});
