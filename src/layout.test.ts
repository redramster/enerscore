import { describe, expect, it } from 'vitest';
import { inTitleBox, layout, ledgerLines, STAVE_HEIGHT, STAVE_SPACE, snapToStave } from './layout';
import { createScore, PAGE_H, PAGE_W } from './model';
import { createPdfScore as pdfScore } from './model';

describe('layout', () => {
  it('puts the title on page 1 only', () => {
    const s = createScore('Prelude');
    expect(layout(s, 0).title).toMatchObject({ text: 'Prelude', x: PAGE_W / 2 });
    expect(layout(s, 1).title).toBeNull();
  });

  it('starts the staves higher on a page without a title', () => {
    const s = createScore('Prelude');
    expect(layout(s, 1).systems[0].top).toBeLessThan(layout(s, 0).systems[0].top);
    expect(layout(s, 1).systems.length).toBeGreaterThanOrEqual(layout(s, 0).systems.length);
  });

  it('gives a single-stave system one G clef stave', () => {
    const sys = layout(createScore('x'), 0).systems[0];
    expect(sys.piano).toBe(false);
    expect(sys.staves).toEqual([{ top: sys.top, clef: 'G' }]);
    expect(sys.bottom - sys.top).toBeCloseTo(STAVE_HEIGHT);
  });

  it('gives a piano system a G clef stave above an F clef stave', () => {
    const sys = layout(createScore('x', 'piano'), 0).systems[0];
    expect(sys.piano).toBe(true);
    expect(sys.staves.map(st => st.clef)).toEqual(['G', 'F']);
    expect(sys.staves[0].top).toBe(sys.top);
    expect(sys.staves[1].top + STAVE_HEIGHT).toBeCloseTo(sys.bottom);
    expect(sys.staves[1].top - sys.staves[0].top).toBeGreaterThan(STAVE_HEIGHT + 2 * STAVE_SPACE);
  });

  it.each([1, 3, 4, 8])('draws %i bars per line, the last bar line at the right end', bars => {
    const sys = layout(createScore('x', 'single', bars), 0).systems[0];
    expect(sys.barXs).toHaveLength(bars);
    expect(sys.barXs[bars - 1]).toBeCloseTo(sys.x1);
    for (let i = 1; i < bars; i++) expect(sys.barXs[i]).toBeGreaterThan(sys.barXs[i - 1]);
  });

  it('makes the bars after the first one equal in width', () => {
    const { barXs } = layout(createScore('x', 'single', 4), 0).systems[0];
    expect(barXs[2] - barXs[1]).toBeCloseTo(barXs[3] - barXs[2]);
    expect(barXs[1] - barXs[0]).toBeCloseTo(barXs[2] - barXs[1]);
  });

  it.each(['single', 'piano'] as const)('keeps every %s system inside the page and apart from the next one', arrangement => {
    for (const pageIndex of [0, 1]) {
      const { systems } = layout(createScore('x', arrangement), pageIndex);
      expect(systems.length).toBeGreaterThan(1);
      for (const sys of systems) {
        expect(sys.x0).toBeGreaterThan(0);
        expect(sys.x1).toBeLessThan(PAGE_W);
        expect(sys.bottom).toBeLessThan(PAGE_H - 15);
      }
      for (let i = 1; i < systems.length; i++) expect(systems[i].top).toBeGreaterThan(systems[i - 1].bottom + 4 * STAVE_SPACE);
    }
  });

  it('numbers the pages from 1', () => {
    expect(layout(createScore('x'), 2).pageNumber.text).toBe('3');
  });
});

describe('inTitleBox', () => {
  const score = createScore('Prelude');
  const title = layout(score, 0).title!;

  it('holds the title text on page 1', () => {
    expect(inTitleBox(score, 0, title.x, title.y - title.size / 2)).toBe(true);
    expect(inTitleBox(score, 0, title.x - 10, title.y - 1)).toBe(true);
  });

  it('does not hold the staves or the page margins', () => {
    const sys = layout(score, 0).systems[0];
    expect(inTitleBox(score, 0, title.x, sys.top)).toBe(false);
    expect(inTitleBox(score, 0, title.x, 2)).toBe(false);
    expect(inTitleBox(score, 0, 5, title.y - 1)).toBe(false);
  });

  it('is wider for a longer name, up to the width that the title can take', () => {
    const long = createScore('A very long name for a piece of music, in three movements');
    const x = title.x - 60;
    expect(inTitleBox(score, 0, x, title.y - 1)).toBe(false);
    expect(inTitleBox(long, 0, x, title.y - 1)).toBe(true);
    expect(inTitleBox(long, 0, title.x - title.maxWidth / 2 - 5, title.y - 1)).toBe(false);
  });

  it('does not exist on a page without a title', () => {
    expect(inTitleBox(score, 1, title.x, title.y - 1)).toBe(false);
  });
});

describe('snapToStave', () => {
  const single = createScore('A');
  const top = layout(single, 0).systems[0].staves[0].top;

  it('moves a point to the nearest line or space of the stave', () => {
    expect(snapToStave(single, 0, top + 0.3)).toBeCloseTo(top, 5);   // the top line
    expect(snapToStave(single, 0, top + 0.8)).toBeCloseTo(top + 1, 5);   // the space below it
    expect(snapToStave(single, 0, top + 4.6)).toBeCloseTo(top + 5, 5);
    expect(snapToStave(single, 0, top + 7.9)).toBeCloseTo(top + 8, 5);   // the bottom line
  });

  it('also snaps above and below the stave, where ledger lines go', () => {
    expect(snapToStave(single, 0, top - 2.2)).toBeCloseTo(top - 2, 5);
    expect(snapToStave(single, 0, top + 11.1)).toBeCloseTo(top + 11, 5);
  });

  it('uses the nearest stave of a piano system', () => {
    const piano = createScore('B', 'piano');
    const [treble, bass] = layout(piano, 0).systems[0].staves;
    expect(snapToStave(piano, 0, bass.top + 3.2)).toBeCloseTo(bass.top + 3, 5);
    expect(snapToStave(piano, 0, treble.top + 6.7)).toBeCloseTo(treble.top + 7, 5);
  });

  it('leaves a point far from every stave where it is', () => {
    expect(snapToStave(single, 0, 10.37)).toBe(10.37);
  });
});

describe('ledgerLines', () => {
  const single = createScore('A');
  const top = layout(single, 0).systems[0].staves[0].top;
  const ys = (x: number, y: number) => ledgerLines(single, 0, x, y).map(l => l.points[1]);

  it('draws none for a note on or next to the stave', () => {
    expect(ys(80, top)).toEqual([]);
    expect(ys(80, top - 1)).toEqual([]);   // the space above the top line
    expect(ys(80, top + 4)).toEqual([]);
    expect(ys(80, top + 9)).toEqual([]);   // the space below the bottom line
  });

  it('draws a line for each line position from the stave out to the note', () => {
    expect(ys(80, top - 2)).toEqual([top - 2]);   // on the first ledger line
    expect(ys(80, top - 3)).toEqual([top - 2]);   // in the space above it
    expect(ys(80, top - 6)).toEqual([top - 2, top - 4, top - 6]);
    expect(ys(80, top + 10)).toEqual([top + 10]);
    expect(ys(80, top + 13)).toEqual([top + 10, top + 12]);
  });

  it('makes short horizontal lines centered on the note, wider than the head', () => {
    const [l] = ledgerLines(single, 0, 80, top - 2);
    expect(l.points[1]).toBe(l.points[3]);
    expect((l.points[0] + l.points[2]) / 2).toBeCloseTo(80, 5);
    expect(l.points[2] - l.points[0]).toBeGreaterThan(2 * 0.62 * STAVE_SPACE);
    expect(l.points[2] - l.points[0]).toBeLessThan(2.5 * STAVE_SPACE);
  });

  it('draws none far from every stave', () => {
    expect(ys(80, 10)).toEqual([]);
  });
});

describe('line options in the layout', () => {
  it('gives a line its own number of bars, and leaves the other lines alone', () => {
    const s = createScore('A');
    s.pages[0].lines = [null, { bars: 2 }];
    const [first, second, third] = layout(s, 0).systems;
    expect(first.bars).toHaveLength(4);
    expect(second.bars).toHaveLength(2);
    expect(second.barXs[1]).toBeCloseTo(second.x1, 5);
    expect(third.bars).toHaveLength(4);
  });

  it('makes room for a time signature after the clef', () => {
    const s = createScore('A');
    s.pages[0].lines = [{ time: '3/4' }];
    const [withTime, without] = layout(s, 0).systems;
    expect(withTime.time).toBe('3/4');
    expect(without.time).toBeNull();
    expect(withTime.firstBarX).toBeGreaterThan(without.firstBarX);
    expect(withTime.bars[0].x0).toBe(withTime.firstBarX);
  });

  it('marks repeats and voltas on their bars', () => {
    const s = createScore('A');
    s.pages[0].lines = [{ bar: [{ repeatStart: true }, {}, { volta: 1, repeatEnd: true }, { volta: 2 }] }];
    const bars = layout(s, 0).systems[0].bars;
    expect(bars.map(b => [b.repeatStart, b.repeatEnd, b.volta])).toEqual([[true, false, null], [false, false, null], [false, true, 1], [false, false, 2]]);
  });
});

describe('key signature in the layout', () => {
  it('makes room for the sharps or flats after the clef, before the time signature', () => {
    const s = createScore('A');
    s.pages[0].lines = [{ key: 3, time: '4/4' }, { key: -2 }];
    const [three, two, none] = layout(s, 0).systems;
    expect(three.key).toBe(3);
    expect(none.key).toBe(0);
    expect(two.firstBarX).toBeGreaterThan(none.firstBarX);
    expect(three.firstBarX - none.firstBarX).toBeGreaterThan(two.firstBarX - none.firstBarX);
  });
});

describe('PDF pages', () => {
  it('have no staves and no title', () => {
    const l = layout(pdfScore('Song', 'f', 2), 0);
    expect(l.systems).toEqual([]);
    expect(l.title).toBeNull();
  });
});

describe('staffs found on a PDF page', () => {
  const score = () => {
    const s = pdfScore('Song', 'f', 2);
    s.pages[0].staves = [{ top: 40, space: 1.8, x0: 15, x1: 190 }];
    return s;
  };

  it('are the lines of the page while the music tools are on', () => {
    const s = score();
    expect(layout(s, 0).systems.map(sys => [sys.top, sys.bottom, sys.x0, sys.x1])).toEqual([[40, 47.2, 15, 190]]);
    expect(layout(s, 1).systems).toEqual([]);
    s.pdf!.tools = false;
    expect(layout(s, 0).systems).toEqual([]);
  });

  it('snap a note to their own line gap and give it ledger lines at that gap', () => {
    const s = score();
    expect(snapToStave(s, 0, 41.0)).toBeCloseTo(40.9, 5);     // half a 1.8 mm gap below the top line
    expect(snapToStave(s, 0, 36.5)).toBeCloseTo(36.4, 5);     // on the second ledger line above
    expect(ledgerLines(s, 0, 100, 36.4).map(l => l.points[1])).toEqual([expect.closeTo(38.2, 5), expect.closeTo(36.4, 5)]);
    expect(snapToStave(s, 0, 100)).toBe(100);                  // far from the staff
  });
});
