import { describe, expect, it } from 'vitest';
import { layout, STAVE_HEIGHT, STAVE_SPACE } from './layout';
import { createScore, PAGE_H, PAGE_W } from './model';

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
