import { arcFor } from './arcs';
import { beamEnds, beamFor, joinStemsToBeam, stemToBeam } from './beams';
import type { Command } from './history';
import { layout, snapToStave } from './layout';
import type { Score, Stroke } from './model';
import { seatSign } from './notemove';
import { recognizeRest, restHeight, restStrokes } from './rests';
import { recognizeSign, signStrokes } from './signs';
import { stemFor } from './stems';

/**
 * What a finished stroke of the notes pen adds to the page: the first shape the stroke
 * matches (lines that join notes come first), or null when it matches none. The notes
 * pen does not draw freely: the line tool does. On a PDF it works only at a staff found
 * on the page.
 */
export function penStroke(score: Score, page: number, drawn: Stroke): Command | null {
  if (score.pdf && !nearStaff(score, page, ...middle(drawn))) return null;
  const pageStrokes = score.pages[page].strokes;
  const stem = stemFor(drawn, pageStrokes);
  if (stem) return { type: 'addStroke', page, stroke: stemToBeam(stem, pageStrokes) };
  const beam = beamFor(drawn, pageStrokes);
  if (beam) {
    // The notes between the two are held by the new beam: their stems reach it.
    const ends = beamEnds(beam, pageStrokes)!;
    const joined = joinStemsToBeam(pageStrokes, ...ends);
    if (joined.length !== pageStrokes.length || joined.some((s, i) => s !== pageStrokes[i])) return { type: 'change', page, before: pageStrokes.slice(), after: [...joined, beam] };
    return { type: 'addStroke', page, stroke: beam };
  }
  const arc = arcFor(drawn, pageStrokes);
  const sign = arc ? null : recognizeSign(drawn);
  const rest = arc || sign ? null : recognizeRest(drawn);
  if (sign) {
    // A flat or sharp sits on its pitch, like a note. Just left of a note, it goes before that note.
    const y = snapToStave(score, page, sign.y);
    const strokes = signStrokes(sign.kind, sign.x, y);
    const added = [...pageStrokes, ...strokes];
    const seated = seatSign(added, { kind: sign.kind, x: sign.x, y, start: pageStrokes.length, count: strokes.length });
    if (seated !== added) return { type: 'change', page, before: pageStrokes.slice(), after: seated };
    return { type: 'addStrokes', page, strokes };
  }
  // A rest sits at its printed height on the stave.
  const shape = arc ?? (rest ? restStrokes('quarter', rest.x, restHeight(score, page, 'quarter', rest.y)) : null);
  return shape ? { type: 'addStrokes', page, strokes: shape } : null;
}

/**
 * On a PDF the music tools work only at a staff found on the page (with the tools on):
 * over it, or out to four ledger lines above and below it. Elsewhere the pen draws
 * plain ink, for text and marks around the music.
 */
export function nearStaff(score: Score, page: number, x: number, y: number): boolean {
  return layout(score, page).systems.some(sys => {
    const space = (sys.bottom - sys.top) / 4;
    return x >= sys.x0 - 2 * space && x <= sys.x1 + 2 * space && y >= sys.top - 5 * space && y <= sys.bottom + 5 * space;
  });
}

function middle(s: Stroke): [number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < s.points.length; i += 2) {
    x0 = Math.min(x0, s.points[i]);
    x1 = Math.max(x1, s.points[i]);
    y0 = Math.min(y0, s.points[i + 1]);
    y1 = Math.max(y1, s.points[i + 1]);
  }
  return [(x0 + x1) / 2, (y0 + y1) / 2];
}

/** A tap with the line tool: a dot as wide as the line. */
export function penDot(page: number, x: number, y: number, width: number): Command {
  return { type: 'addStroke', page, stroke: { width, points: [x, y] } };
}
