import { describe, expect, it } from 'vitest';
import { detectStaffs, type GreyImage } from './staffs';

const PX = 8;   // pixels per mm, as the app renders for detection

/** A white page of w x h mm. */
function page(w = 200, h = 120): GreyImage {
  return { width: w * PX, height: h * PX, data: new Uint8Array(w * PX * h * PX).fill(255) };
}
function hline(img: GreyImage, y: number, x0: number, x1: number, thick = 1, slope = 0): void {
  for (let x = Math.round(x0 * PX); x < Math.round(x1 * PX); x++) {
    const yy = Math.round(y * PX + slope * (x - x0 * PX));
    for (let t = 0; t < thick; t++) if (yy + t >= 0 && yy + t < img.height) img.data[(yy + t) * img.width + x] = 0;
  }
}
function staff(img: GreyImage, top: number, space: number, x0 = 15, x1 = 190, lines = 5, slope = 0): void {
  for (let i = 0; i < lines; i++) hline(img, top + i * space, x0, x1, 1, slope);
}
function box(img: GreyImage, x: number, y: number, w: number, h: number): void {
  for (let yy = Math.round(y * PX); yy < Math.round((y + h) * PX); yy++)
    for (let xx = Math.round(x * PX); xx < Math.round((x + w) * PX); xx++) img.data[yy * img.width + xx] = 0;
}

describe('detecting staffs', () => {
  it('finds each staff with its top, line gap and ends', () => {
    const img = page();
    staff(img, 20, 1.75);
    staff(img, 50, 1.75, 25, 190);
    const { staffs, straight } = detectStaffs(img, PX);
    expect(straight).toBe(true);
    expect(staffs).toHaveLength(2);
    expect(staffs[0].top).toBeCloseTo(20, 0);
    expect(staffs[0].space).toBeCloseTo(1.75, 1);
    expect(staffs[1].x0).toBeCloseTo(25, 0);
    expect(staffs[1].x1).toBeCloseTo(190, 0);
  });

  it('finds both staffs of a piano system, with notes, stems and bar lines on them', () => {
    const img = page();
    staff(img, 30, 2);
    staff(img, 48, 2);
    for (let x = 30; x < 180; x += 12) {
      box(img, x, 33.2, 2.4, 1.6);         // note heads
      box(img, x + 2.2, 26, 0.15, 8);      // stems
    }
    box(img, 100, 30, 0.2, 26);            // a bar line through both staves
    const { staffs } = detectStaffs(img, PX);
    expect(staffs.map(s => Math.round(s.top))).toEqual([30, 48]);
  });

  it('leaves out text, a single line and six-line guitar tab', () => {
    const img = page();
    for (let x = 15; x < 190; x += 4) box(img, x, 10, 2.5, 3);   // a row of text
    hline(img, 30, 15, 190);                                     // a lone line
    staff(img, 50, 2.5, 15, 190, 6);                             // tab
    staff(img, 85, 2);
    const { staffs } = detectStaffs(img, PX);
    expect(staffs.map(s => Math.round(s.top))).toEqual([85]);
  });

  it('ignores scattered dark specks', () => {
    const img = page();
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 20000; i++) img.data[Math.floor(rnd() * img.data.length)] = 0;
    staff(img, 60, 1.8);
    expect(detectStaffs(img, PX).staffs.map(s => Math.round(s.top))).toEqual([60]);
  });

  it('finds the staffs of a slightly tilted scan', () => {
    const img = page();
    staff(img, 30, 2, 15, 190, 5, 0.002);   // drops about 0.35 mm across the page
    staff(img, 70, 2, 15, 190, 5, 0.002);
    const { staffs, straight } = detectStaffs(img, PX);
    expect(straight).toBe(true);
    expect(staffs.map(s => s.top)).toEqual([expect.closeTo(30.2, 0), expect.closeTo(70.2, 0)]);
  });

  it('calls a tilted page not straight, and finds no staffs on it', () => {
    const img = page();
    staff(img, 40, 2, 15, 190, 5, 0.012);   // drops about 2 mm across the page
    const result = detectStaffs(img, PX);
    expect(result.staffs).toEqual([]);
    expect(result.straight).toBe(false);
  });
});
