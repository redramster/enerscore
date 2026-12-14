/**
 * Finds the five-line staffs on a page image (a rendered PDF page), so the music tools
 * can snap to them. The PDF's own notes are not read.
 */

/** A page image in grey: one byte a pixel, 0 is black. */
export type GreyImage = { width: number; height: number; data: Uint8Array };
/** A staff in mm from the image's top left: its top line, the gap between its lines, and where the lines start and end. */
export type DetectedStaff = { top: number; space: number; x0: number; x1: number };
/**
 * straight: false when the page is tilted so much that a staff drops by more than half a
 * line gap across its width. The tools would put notes on the wrong line there, so a
 * tilted page gets no staffs.
 */
export type Detection = { staffs: DetectedStaff[]; straight: boolean };

/** Darker than this counts as ink. */
const DARK = 140;
/** A staff line is at least this long (mm). */
const MIN_LINE = 20;
/** Gaps in a line up to this wide (mm) are print or scan defects, not the end of the line. */
const LINE_GAP = 0.4;
/** A staff line is at most this thick (mm); thicker bands are text or beams. */
const MAX_THICK = 1;
/** The gaps between the five lines may differ from their mean by this part. */
const GAP_TOLERANCE = 0.2;
const MIN_SPACE = 1;
const MAX_SPACE = 3.5;
/** The tilts tried, as the slope of a line (rise over run). 0.026 is about 1.5 degrees. */
const MAX_SLOPE = 0.026;
const SLOPE_STEP = 0.0005;

type Line = { y: number; x0: number; x1: number };

export function detectStaffs(img: GreyImage, pxPerMm: number): Detection {
  const { width, height, data } = img;
  // The ink pixels, once; every tilt below is tried on them.
  const xs: number[] = [];
  const ys: number[] = [];
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if (data[row + x] < DARK) {
        xs.push(x);
        ys.push(y);
      }
    }
  }
  if (xs.length === 0) return { staffs: [], straight: true };

  const cx = width / 2;
  const slope = bestSlope(xs, ys, cx, height);
  // Row r of the tilted page: the pixels on the line through (cx, r) with this slope.
  const rowAt = (x: number, y: number) => Math.round(y - slope * (x - cx));
  const counts = new Int32Array(height);
  for (let i = 0; i < xs.length; i++) {
    const r = rowAt(xs[i], ys[i]);
    if (r >= 0 && r < height) counts[r]++;
  }

  const minRun = MIN_LINE * pxPerMm;
  const maxGap = Math.max(2, Math.round(LINE_GAP * pxPerMm));
  const ink = (x: number, r: number) => {
    const y = Math.round(r + slope * (x - cx));
    return y >= 0 && y < height && data[y * width + x] < DARK;
  };
  /** The longest stretch of ink along tilted row r, allowing small gaps. */
  const longestRun = (r: number): [number, number] => {
    let best: [number, number] = [0, -1];
    let start = -1;
    let last = -1;
    for (let x = 0; x < width; x++) {
      if (!ink(x, r)) continue;
      if (start < 0 || x - last > maxGap + 1) start = x;
      last = x;
      if (last - start > best[1] - best[0]) best = [start, last];
    }
    return best;
  };

  // Rows that hold a long line, joined into bands one line thick.
  const lines: Line[] = [];
  let band: { r0: number; r1: number; weight: number; sum: number; x0: number; x1: number } | null = null;
  const closeBand = () => {
    if (band && band.r1 - band.r0 + 1 <= MAX_THICK * pxPerMm) lines.push({ y: band.sum / band.weight, x0: band.x0, x1: band.x1 });
    band = null;
  };
  for (let r = 0; r < height; r++) {
    const run = counts[r] >= minRun ? longestRun(r) : null;
    if (!run || run[1] - run[0] < minRun) {
      closeBand();
      continue;
    }
    if (!band) band = { r0: r, r1: r, weight: 0, sum: 0, x0: run[0], x1: run[1] };
    band.r1 = r;
    band.weight += counts[r];
    band.sum += counts[r] * r;
    if (run[1] - run[0] > band.x1 - band.x0) [band.x0, band.x1] = run;
  }
  closeBand();

  const staffs: DetectedStaff[] = [];
  let straight = true;
  const evenGap = (a: Line, b: Line, gap: number) => Math.abs(b.y - a.y - gap) <= gap * GAP_TOLERANCE;
  for (let i = 0; i + 4 < lines.length; ) {
    const five = lines.slice(i, i + 5);
    const gap = (five[4].y - five[0].y) / 4;
    const even = gap >= MIN_SPACE * pxPerMm && gap <= MAX_SPACE * pxPerMm && five.every((l, k) => k === 0 || evenGap(five[k - 1], l, gap));
    // A sixth line at the same gap makes it something else, such as guitar tab.
    const sixth = (i > 0 && evenGap(lines[i - 1], five[0], gap)) || (i + 5 < lines.length && evenGap(five[4], lines[i + 5], gap));
    if (even && sixth) {
      // Skip the whole run of evenly spaced lines.
      while (i + 5 < lines.length && evenGap(lines[i + 4], lines[i + 5], gap)) i++;
      i += 5;
      continue;
    }
    if (!even) {
      i++;
      continue;
    }
    const x0 = Math.min(...five.map(l => l.x0));
    const x1 = Math.max(...five.map(l => l.x1));
    if (Math.abs(slope) * (x1 - x0) > gap / 2) straight = false;
    // The top line where it crosses the middle of the page, as found; at the staff's own middle it is the same within half a gap.
    staffs.push({ top: five[0].y / pxPerMm, space: gap / pxPerMm, x0: x0 / pxPerMm, x1: x1 / pxPerMm });
    i += 5;
  }
  if (!straight) return { staffs: [], straight };
  // A page tilted so much that no line held together is not straight either.
  if (staffs.length === 0 && Math.abs(slope) * width > 2 * pxPerMm) return { staffs: [], straight: false };
  return { staffs, straight };
}

/**
 * The tilt of the page: the slope at which the ink falls into the sharpest rows. Staff
 * lines are the longest straight marks on a page of music, so they decide it.
 */
function bestSlope(xs: number[], ys: number[], cx: number, height: number): number {
  const pad = Math.ceil(MAX_SLOPE * cx) + 1;
  const hist = new Int32Array(height + 2 * pad);
  let best = 0;
  let bestScore = -1;
  for (let s = -MAX_SLOPE; s <= MAX_SLOPE + 1e-9; s += SLOPE_STEP) {
    hist.fill(0);
    for (let i = 0; i < xs.length; i++) hist[Math.round(ys[i] - s * (xs[i] - cx)) + pad]++;
    let score = 0;
    for (let k = 0; k < hist.length; k++) score += hist[k] * hist[k];
    // Prefer level when two tilts are as sharp.
    if (score > bestScore || (score === bestScore && Math.abs(s) < Math.abs(best))) {
      bestScore = score;
      best = s;
    }
  }
  return Math.abs(best) < SLOPE_STEP / 2 ? 0 : best;
}
