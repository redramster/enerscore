import { describe, expect, it } from 'vitest';
import { snapToStave } from './layout';
import { createPdfScore, createScore, type Stroke } from './model';
import { noteStrokes } from './notes';
import { nearStaff, penDot, penStroke } from './pen';
import { recognizeSign, signStrokes } from './signs';
import { placedSigns } from './symbols';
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

  it('seats a sign drawn just left of a note before that note, as a dragged note has it', () => {
    const score = createScore('S');
    const sign = recognizeSign(box)!;
    const y = snapToStave(score, 0, sign.y);
    // The note is one line or space below where the flat was drawn, and a little to the right.
    const note = noteStrokes('filled', sign.x + 4, y + 1);
    score.pages[0].strokes = [...note];
    const c = penStroke(score, 0, box)!;
    expect(c.type).toBe('change');
    const after = (c as { after: Stroke[] }).after;
    const [flat] = placedSigns(after);
    expect(placedSigns(after)).toHaveLength(1);
    expect(flat.kind).toBe('flat');
    expect(flat.x).toBeCloseTo(sign.x + 0.8, 1);   // 3.2 left of the head
    expect(flat.y).toBeCloseTo(y + 1, 2);
  });

  it('puts the drawn sign in place of the sign that the note had', () => {
    const score = createScore('S');
    const sign = recognizeSign(box)!;
    const y = snapToStave(score, 0, sign.y);
    score.pages[0].strokes = [...signStrokes('sharp', sign.x + 1.1, y), ...noteStrokes('filled', sign.x + 4, y)];
    const after = (penStroke(score, 0, box) as { after: Stroke[] }).after;
    expect(placedSigns(after).map(s => s.kind)).toEqual(['flat']);
  });

  it('leaves a drawn sign where it is when no note is just right of it', () => {
    const score = createScore('S');
    const sign = recognizeSign(box)!;
    score.pages[0].strokes = noteStrokes('filled', sign.x + 20, snapToStave(score, 0, sign.y));
    expect(penStroke(score, 0, box)!.type).toBe('addStrokes');
  });

  it('leaves a dot of the line width for a tap with the line tool', () => {
    expect(penDot(0, 50, 60, 0.6)).toEqual({ type: 'addStroke', page: 0, stroke: { width: 0.6, points: [50, 60] } });
  });
});
