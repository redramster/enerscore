import { describe, expect, it } from 'vitest';
import { createPdfScore, createScore, type Stroke } from './model';
import { nearStaff, penDot, penStroke } from './pen';
import { recognizeSign } from './signs';
import drawn from './signs.drawn.json';

// A flat drawn by hand: on a score it becomes a printed flat.
const box: Stroke = (drawn as { drawn: string; stroke: Stroke }[]).find(d => d.drawn === 'flat')!.stroke;

describe('the pen', () => {
  it('turns a matching shape into its sign on a score', () => {
    expect(recognizeSign(box)).not.toBeNull();
    const c = penStroke(createScore('S'), 0, box);
    expect(c!.type).toBe('addStrokes');
  });

  it('adds nothing on a PDF page without staffs', () => {
    expect(penStroke(createPdfScore('P', 'f', 2), 1, box)).toBeNull();
  });

  it('adds nothing for a stroke that is no shape: the notes pen does not draw freely', () => {
    expect(penStroke(createScore('S'), 0, { width: 0.6, points: [20, 20, 25, 22, 31, 19, 40, 26] })).toBeNull();
  });

  it('turns a shape into its sign at a staff found on a PDF, and nowhere else on the page', () => {
    const [x, y] = [box.points[0], box.points[1]];
    const pdf = createPdfScore('P', 'f', 1);
    pdf.pages[0].staves = [{ top: y - 2, space: 1.8, x0: x - 50, x1: x + 50 }];
    expect(nearStaff(pdf, 0, x, y)).toBe(true);
    expect(penStroke(pdf, 0, box)!.type).toBe('addStrokes');
    expect(nearStaff(pdf, 0, x, y + 40)).toBe(false);
    pdf.pdf!.tools = false;
    expect(penStroke(pdf, 0, box)).toBeNull();
  });

  it('leaves a dot of the line width for a tap with the line tool', () => {
    expect(penDot(0, 50, 60, 0.6)).toEqual({ type: 'addStroke', page: 0, stroke: { width: 0.6, points: [50, 60] } });
  });
});
