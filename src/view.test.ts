import { describe, expect, it } from 'vitest';
import { PAGE_H, PAGE_W } from './model';
import { anchor, canvasRatio, clampZoom, fit, MAX_CANVAS_PX, pageSize, nextView, placeAxis, swipeDirection, tapTurn, ZOOM_MAX, zoomAbout, zoomLabel, zoomSteps, nextZoom } from './view';

// An 11-inch iPad in landscape, below the toolbar.
const LANDSCAPE = fit(1180, 768);
// The same iPad in portrait.
const PORTRAIT = fit(820, 1128);

describe('fit', () => {
  it('measures the scale that fills the width and the scale that shows the whole page', () => {
    expect(LANDSCAPE.kWidth).toBeCloseTo((1180 - 2 * LANDSCAPE.pad) / PAGE_W);
    expect(LANDSCAPE.kPage).toBeCloseTo((768 - 2 * LANDSCAPE.pad) / PAGE_H);
    expect(LANDSCAPE.kPage).toBeLessThan(LANDSCAPE.kWidth);
  });

  it('never makes the whole-page scale larger than the full-width scale', () => {
    const tall = fit(400, 2000);
    expect(tall.kPage).toBe(tall.kWidth);
  });
});

describe('zoom', () => {
  it('is 1 at 100%, which fills the width', () => {
    expect(pageSize(1, LANDSCAPE).w).toBe(Math.floor(PAGE_W * LANDSCAPE.kWidth));
    expect(zoomLabel(1)).toBe('100%');
  });

  it('steps through the whole page, 100%, 150% and 200%', () => {
    const [page, ...rest] = zoomSteps(LANDSCAPE);
    expect(rest).toEqual([1, 1.5, 2]);
    const { h } = pageSize(page, LANDSCAPE);
    expect(h).toBeLessThanOrEqual(768 - 2 * LANDSCAPE.pad);
    expect(h).toBeGreaterThan(768 - 2 * LANDSCAPE.pad - 2);
    expect(zoomLabel(page)).toMatch(/^\d+%$/);
  });

  it('leaves out the whole-page step when the whole page already fits at the full width', () => {
    expect(zoomSteps(fit(400, 2000))).toEqual([1, 1.5, 2]);
  });

  it('goes from 100% up, then to the whole page, then back to 100%', () => {
    const page = zoomSteps(LANDSCAPE)[0];
    expect(nextZoom(1, LANDSCAPE)).toBe(1.5);
    expect(nextZoom(1.5, LANDSCAPE)).toBe(2);
    expect(nextZoom(2, LANDSCAPE)).toBe(page);
    expect(nextZoom(page, LANDSCAPE)).toBe(1);
  });

  it('goes to the next step above a pinched zoom', () => {
    expect(nextZoom(1.23, LANDSCAPE)).toBe(1.5);
    expect(nextZoom(2.6, LANDSCAPE)).toBe(zoomSteps(LANDSCAPE)[0]);
  });

  it('stays between the whole page and three times the width', () => {
    expect(clampZoom(0.01, LANDSCAPE)).toBeCloseTo(LANDSCAPE.kPage / LANDSCAPE.kWidth);
    expect(clampZoom(50, LANDSCAPE)).toBe(ZOOM_MAX);
    expect(clampZoom(1.7, LANDSCAPE)).toBe(1.7);
  });

  it('keeps the A4 proportions of the page', () => {
    const { w, h } = pageSize(1.3, PORTRAIT);
    expect(h / w).toBeCloseTo(PAGE_H / PAGE_W, 2);
  });
});

describe('placeAxis', () => {
  it('centres a page that fits', () => {
    expect(placeAxis(0, 400, 1000, 14)).toBe(300);
    expect(placeAxis(-500, 400, 1000, 14)).toBe(300);
  });

  it('keeps a larger page from leaving the screen', () => {
    // Page of 2000 in a stage of 1000 with a margin of 14: from 14 down to 1000 - 2000 - 14.
    expect(placeAxis(500, 2000, 1000, 14)).toBe(14);
    expect(placeAxis(-5000, 2000, 1000, 14)).toBe(-1014);
    expect(placeAxis(-300, 2000, 1000, 14)).toBe(-300);
  });
});

describe('zoomAbout', () => {
  it('keeps the page point under the fingers', () => {
    const start = { x: 14, y: 14, ...pageSize(1, LANDSCAPE) };
    const a = anchor(600, 300, start.x, start.y, start.w, start.h);
    const next = zoomAbout(2, LANDSCAPE, 600, 300, a);
    // The same fraction of the page is still at (600, 300).
    expect((600 - next.x) / next.w).toBeCloseTo(a.fx, 3);
    expect((300 - next.y) / next.h).toBeCloseTo(a.fy, 3);
    expect(next.z).toBe(2);
  });

  it('follows the fingers when they move while they pinch', () => {
    const start = { x: 14, y: 14, ...pageSize(1, LANDSCAPE) };
    const a = anchor(600, 300, start.x, start.y, start.w, start.h);
    const next = zoomAbout(1, LANDSCAPE, 650, 340, a);
    expect(next.x).toBeCloseTo(start.x + 50);
    expect(next.y).toBeCloseTo(start.y + 40);
  });

  it('clamps the zoom', () => {
    const a = anchor(0, 0, 0, 0, 100, 100);
    expect(zoomAbout(99, LANDSCAPE, 0, 0, a).z).toBe(ZOOM_MAX);
  });
});

describe('canvasRatio', () => {
  it('uses the device pixel ratio for a normal page', () => {
    expect(canvasRatio(1152, 1629, 2)).toBe(2);
  });

  it('lowers the ratio for a zoomed page so the canvas stays under the pixel limit', () => {
    const w = 3456;
    const h = 4888;
    const r = canvasRatio(w, h, 2);
    expect(r).toBeLessThan(2);
    expect(w * r * h * r).toBeLessThanOrEqual(MAX_CANVAS_PX * 1.001);
  });
});

describe('swipeDirection', () => {
  it('turns to the next page on a swipe to the left, and back on a swipe to the right', () => {
    expect(swipeDirection(-120, 10, 200)).toBe('next');
    expect(swipeDirection(150, -20, 300)).toBe('prev');
  });

  it('turns no page on a short, slow or mostly vertical movement', () => {
    expect(swipeDirection(-40, 0, 100)).toBeNull();
    expect(swipeDirection(-200, 0, 1500)).toBeNull();
    expect(swipeDirection(-100, 90, 200)).toBeNull();
  });
});

describe('nextView', () => {
  // Five staffs on a 297 mm page, a view 140 mm tall.
  const staffs = [40, 90, 140, 190, 240].map(t => ({ top: t, bottom: t + 8 }));

  it('brings the first staff that is not all in view to the top', () => {
    expect(nextView(staffs, 0, 140, 297, 'next')).toBe(130);   // the staff at 140 ends at 148, below the view
    expect(nextView(staffs, 40, 100, 297, 'next')).toBe(130);   // a shorter view: the staff at 140 is cut
  });

  it('stops at the bottom of the page', () => {
    const low = [...staffs, { top: 280, bottom: 288 }];
    expect(nextView(low, 130, 140, 297, 'next')).toBe(157);
  });

  it('turns the page when the last staff is all in view', () => {
    expect(nextView(staffs, 130, 140, 297, 'next')).toBe('turn');   // 130..270 shows the staffs at 140, 190 and 240
    expect(nextView(staffs, 157, 140, 297, 'next')).toBe('turn');
    expect(nextView(staffs.slice(0, 2), 0, 140, 297, 'next')).toBe('turn');
  });

  it('goes back so the last staff above the view comes to the bottom, and turns back at the top', () => {
    expect(nextView(staffs, 157, 140, 297, 'prev')).toBe(12);   // the staff at 140 ends at 148, so the view ends at 152
    expect(nextView(staffs, 0, 140, 297, 'prev')).toBe('turn');
  });
});

describe('moving through a page without staffs', () => {
  it('moves a screen at a time, then turns the page', () => {
    expect(nextView([], 0, 100, 297, 'next')).toBeCloseTo(85);
    expect(nextView([], 150, 100, 297, 'next')).toBeCloseTo(197);
    expect(nextView([], 197, 100, 297, 'next')).toBe('turn');
    expect(nextView([], 197, 100, 297, 'prev')).toBeCloseTo(112);
    expect(nextView([], 50, 100, 297, 'prev')).toBe(0);
    expect(nextView([], 0, 100, 297, 'prev')).toBe('turn');
  });
});

describe('tapTurn', () => {
  it('goes back on a tap in the left quarter and forward in the right quarter', () => {
    expect(tapTurn(100, 1000, 0, 0, 120)).toBe('prev');
    expect(tapTurn(900, 1000, 2, 3, 120)).toBe('next');
  });

  it('does nothing in the middle half, which stays for swipes', () => {
    expect(tapTurn(260, 1000, 0, 0, 120)).toBeNull();
    expect(tapTurn(500, 1000, 0, 0, 120)).toBeNull();
    expect(tapTurn(740, 1000, 0, 0, 120)).toBeNull();
  });

  it('is not a tap when the finger moves or stays down long', () => {
    expect(tapTurn(100, 1000, 30, 0, 120)).toBeNull();
    expect(tapTurn(100, 1000, 0, 0, 900)).toBeNull();
  });
});
