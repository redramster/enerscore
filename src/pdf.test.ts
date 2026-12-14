import { describe, expect, it } from 'vitest';
import { layout } from './layout';
import { createPdfScore, createScore } from './model';
import { buildPdf, pageTransform, plainText } from './pdf';

const MM = 72 / 25.4;   // PDF points per mm

function sample() {
  const score = createScore('Prelude');
  score.pages[0].strokes.push({ width: 0.6, points: [20, 100, 40, 110, 60, 100, 80, 110] });
  score.pages.push({ strokes: [{ width: 1, points: [50, 50] }] });
  return score;
}

/** The drawing commands of each page. */
function pageStreams(pdf: string): string[] {
  return pdf.split(/\bstream\r?\n/).slice(1).map(s => s.split('endstream')[0]);
}

/** True when the page has a "move to" command at (x, y), in PDF points from the bottom left. */
function hasMoveTo(stream: string, x: number, y: number): boolean {
  for (const m of stream.matchAll(/^([\d.]+) ([\d.]+) m$/gm)) {
    if (Math.abs(Number(m[1]) - x) < 0.01 && Math.abs(Number(m[2]) - y) < 0.01) return true;
  }
  return false;
}

describe('pageTransform', () => {
  it('draws A4 one to one', () => {
    expect(pageTransform('a4')).toEqual({ s: 1, ox: 0, oy: 0, width: 210, height: 297 });
  });

  it('scales the A4 page to fit Letter and centres it', () => {
    const t = pageTransform('letter');
    expect(t.s).toBeCloseTo(279.4 / 297);
    expect(t.oy).toBeCloseTo(0);
    expect(t.ox).toBeCloseTo((215.9 - 210 * t.s) / 2);
    expect(t.ox).toBeGreaterThan(0);
  });
});

describe('buildPdf', () => {
  it('makes one PDF page per score page, in the chosen paper size', () => {
    const a4 = buildPdf(sample(), 'a4', { text: plainText, compress: false });
    expect(a4.getNumberOfPages()).toBe(2);
    expect(a4.internal.pageSize.getWidth()).toBeCloseTo(210);
    expect(a4.internal.pageSize.getHeight()).toBeCloseTo(297);

    const letter = buildPdf(sample(), 'letter', { text: plainText, compress: false });
    expect(letter.getNumberOfPages()).toBe(2);
    expect(letter.internal.pageSize.getWidth()).toBeCloseTo(215.9);
    expect(letter.internal.pageSize.getHeight()).toBeCloseTo(279.4);
  });

  it('draws the strokes as vector curves with their width and round ends', () => {
    const [page1] = pageStreams(buildPdf(sample(), 'a4', { text: plainText, compress: false }).output());
    expect(page1).toMatch(/ c\n/);                                   // curve command
    const widths = [...page1.matchAll(/^([\d.]+) w$/gm)].map(m => Number(m[1]));
    expect(widths.some(w => Math.abs(w - 0.6 * MM) < 0.001)).toBe(true);   // stroke width 0.6 mm, in points
    expect(page1).toMatch(/\b1 J\n/);                                // round line cap
    expect(page1).not.toMatch(/\/Subtype \/Image/);
  });

  it('draws the staves at their layout position on A4', () => {
    const score = sample();
    const [page1] = pageStreams(buildPdf(score, 'a4', { text: plainText, compress: false }).output());
    const sys = layout(score, 0).systems[0];
    expect(hasMoveTo(page1, sys.x0 * MM, (297 - sys.top) * MM)).toBe(true);
  });

  it('scales the staves on Letter', () => {
    const score = sample();
    const [page1] = pageStreams(buildPdf(score, 'letter', { text: plainText, compress: false }).output());
    const t = pageTransform('letter');
    const sys = layout(score, 0).systems[0];
    expect(hasMoveTo(page1, (t.ox + sys.x0 * t.s) * MM, (279.4 - (t.oy + sys.top * t.s)) * MM)).toBe(true);
    // The unscaled position must not be there.
    expect(hasMoveTo(page1, sys.x0 * MM, (279.4 - sys.top) * MM)).toBe(false);
  });

  it('writes the score name on page 1', () => {
    const [page1, page2] = pageStreams(buildPdf(sample(), 'a4', { text: plainText, compress: false }).output());
    expect(page1).toContain('(Prelude) Tj');
    expect(page2).not.toContain('(Prelude) Tj');
  });
});

describe('a PDF score', () => {
  // A 1 x 1 white JPEG.
  const JPEG =
    'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/yQALCAABAAEBAREA/8wABgAQEAX/2gAIAQEAAD8A0s8g/9k=';

  it('puts the picture of each page under the ink, at its place on the paper', () => {
    const score = createPdfScore('Song', 'f', 2);
    score.pages[0].strokes.push({ width: 0.6, points: [20, 100, 40, 110] });
    const box = { x: 0, y: 12.6, w: 210, h: 271.8 };
    const pdf = buildPdf(score, 'a4', { text: plainText, compress: false, backgrounds: [{ jpeg: JPEG, box }, null] }).output();
    const streams = pageStreams(pdf);
    // Page 1 draws the image (Do) before the ink; page 2 has no image.
    expect(streams[0]).toMatch(/\/I\d+ Do/);
    expect(streams[0].indexOf(' Do')).toBeLessThan(streams[0].indexOf(' m'));
    // Full width, 271.8 mm high, 12.6 mm from the top: placed from the bottom left in points.
    const [w, h, , y] = streams[0].match(/([\d.]+) 0 0 ([\d.]+) ([\d.]+) ([\d.]+) cm\s*\/I\d+ Do/)!.slice(1).map(Number);
    expect(w).toBeCloseTo(210 * MM, 2);
    expect(h).toBeCloseTo(271.8 * MM, 2);
    expect(y).toBeCloseTo((297 - 12.6 - 271.8) * MM, 2);
    expect(streams[1]).not.toMatch(/ Do/);
    // No staves or title of ours on a PDF page.
    expect(pdf).not.toContain('(Song) Tj');
  });
});
