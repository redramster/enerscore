// @vitest-environment jsdom
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { layout } from './layout';
import type { Stroke } from './model';
import { readMusicXml, unzipMxl } from './musicxml';
import { findHead } from './notes';
import { placedStems } from './flags';

const note = (step: string, octave: number, dur: number, type: string, extra = '') =>
  `<note><pitch><step>${step}</step>${extra.includes('<alter>') ? '' : ''}<octave>${octave}</octave></pitch><duration>${dur}</duration><type>${type}</type>${extra}</note>`;

const SINGLE = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <work><work-title>Little Tune</work-title></work>
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <barline location="left"><repeat direction="forward"/></barline>
      <attributes><divisions>2</divisions><key><fifths>1</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
      ${note('C', 4, 2, 'quarter')}
      ${note('D', 4, 1, 'eighth', '<beam number="1">begin</beam>')}
      ${note('E', 4, 1, 'eighth', '<beam number="1">end</beam>')}
      <note><rest/><duration>2</duration><type>quarter</type></note>
      <note><pitch><step>F</step><alter>1</alter><octave>4</octave></pitch><duration>2</duration><type>quarter</type><accidental>sharp</accidental></note>
    </measure>
    <measure number="2">
      <barline location="left"><ending number="1" type="start"/></barline>
      ${note('C', 5, 4, 'half')}
      <note><chord/><pitch><step>E</step><octave>5</octave></pitch><duration>4</duration><type>half</type></note>
      ${note('G', 4, 3, 'quarter', '<dot/>')}
      ${note('A', 4, 1, 'eighth')}
      <barline location="right"><ending number="1" type="stop"/><repeat direction="backward"/></barline>
    </measure>
    <measure number="3">
      <note><rest measure="yes"/><duration>8</duration></note>
    </measure>
  </part>
</score-partwise>`;

const heads = (strokes: Stroke[]) => strokes.map(findHead).filter(h => h !== null);

describe('readMusicXml', () => {
  const score = readMusicXml(SINGLE, 'tune.musicxml');
  const strokes = score.pages[0].strokes;
  const sys = layout(score, 0).systems[0];
  const top = sys.staves[0].top;

  it('takes the title, and puts the key, time, repeats and ending on the line', () => {
    expect(score.name).toBe('Little Tune');
    expect(score.arrangement).toBe('single');
    expect(score.pages[0].lines?.[0]).toMatchObject({ key: 1, time: '4/4', bars: 3 });
    expect(sys.bars.map(b => [b.repeatStart, b.repeatEnd, b.volta])).toEqual([[true, false, null], [false, true, 1], [false, false, null]]);
  });

  it('places each note head on its pitch, in time order within its bar', () => {
    const hs = heads(strokes);
    expect(hs).toHaveLength(8);
    const ys = hs.map(h => h.y - top);
    expect(ys.slice(0, 4)).toEqual([10, 9, 8, 7]);   // C4 below the stave, D4, E4, F♯4
    expect(ys.slice(4)).toEqual([3, 1, 6, 5]);   // C5 and E5 together, G4, A4
    const xs = hs.map(h => h.x);
    expect(xs[0]).toBeGreaterThan(sys.bars[0].x0);
    expect(xs[3]).toBeLessThan(sys.bars[0].x1);
    expect(xs[0]).toBeLessThan(xs[1]);
    expect(xs[4]).toBeCloseTo(xs[5], 5);   // a chord shares its place
    expect(xs[6]).toBeGreaterThan(sys.bars[1].x0);
  });

  it('draws the ledger line, the sharp, stems, a beam, a flag, a dot and the rests', () => {
    expect(strokes.some(s => s.width === 0.22 && s.points[1] === top + 10)).toBe(true);
    expect(strokes.filter(s => s.width === 0.7 && s.points.length === 4)).toHaveLength(2);   // the bars of the sharp
    expect(placedStems(strokes).length).toBeGreaterThanOrEqual(3);
    const beams = strokes.filter(s => s.width === 1 && s.points.length === 4 && Math.abs(s.points[2] - s.points[0]) > 3);
    expect(beams).toHaveLength(1);
    expect(strokes.filter(s => s.width === 0.5 && s.points.length === 34)).toHaveLength(1);   // the flag of the last eighth
    expect(strokes.filter(s => s.width === 0.8 && s.points.length === 2)).toHaveLength(1);   // the dot
    expect(strokes.filter(s => s.width === 0.55)).toHaveLength(1);   // the quarter rest
    const wholeRest = strokes.filter(s => s.width === 1 && s.points.length === 4 && Math.abs(s.points[2] - s.points[0]) < 2);
    expect(wholeRest).toHaveLength(1);
    expect(wholeRest[0].points[0]).toBeGreaterThan(sys.bars[2].x0);
  });

  it('makes the half notes empty heads', () => {
    expect(strokes.filter(s => s.width === 0.3 && s.points.length === 52)).toHaveLength(2);
  });
});

describe('a piano part and a compressed file', () => {
  const PIANO = `<score-partwise><part-list><score-part id="P1"><part-name>P</part-name></score-part></part-list><part id="P1">
    <measure number="1">
      <attributes><divisions>1</divisions><staves>2</staves><clef number="1"><sign>G</sign></clef><clef number="2"><sign>F</sign></clef></attributes>
      <note><pitch><step>G</step><octave>4</octave></pitch><duration>4</duration><type>whole</type><staff>1</staff></note>
      <backup><duration>4</duration></backup>
      <note><pitch><step>G</step><octave>2</octave></pitch><duration>4</duration><type>whole</type><staff>2</staff></note>
    </measure></part></score-partwise>`;

  it('puts staff 2 notes on the bass stave of a piano score', () => {
    const score = readMusicXml(PIANO, 'two-hands.musicxml');
    expect(score.name).toBe('two-hands');
    expect(score.arrangement).toBe('piano');
    const [treble, bass] = layout(score, 0).systems[0].staves;
    const hs = heads(score.pages[0].strokes);
    expect(hs.map(h => h.y)).toEqual([treble.top + 6, bass.top + 8]);
    expect(hs[0].x).toBeCloseTo(hs[1].x, 5);   // same time
    expect(placedStems(score.pages[0].strokes)).toHaveLength(0);   // whole notes have no stem
  });

  it('reads the music out of a .mxl file', () => {
    const container = '<container><rootfiles><rootfile full-path="music/score.xml"/></rootfiles></container>';
    // In jsdom, TextEncoder makes arrays of another realm, which fflate takes for folders.
    const u8 = (t: string) => new Uint8Array([...strToU8(t)]);
    const bytes = zipSync({ 'META-INF/container.xml': u8(container), 'music/score.xml': u8(PIANO) });
    expect(unzipMxl(bytes)).toBe(PIANO);
  });

  it('fills more pages when the piece is long', () => {
    const measures = Array.from({ length: 60 }, (_, i) => `<measure number="${i + 1}">${i === 0 ? '<attributes><divisions>1</divisions></attributes>' : ''}<note><pitch><step>B</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note></measure>`).join('');
    const score = readMusicXml(`<score-partwise><part id="P1">${measures}</part></score-partwise>`, 'long');
    expect(score.pages.length).toBeGreaterThan(1);
    expect(score.pages.reduce((n, p) => n + heads(p.strokes).length, 0)).toBe(60);
  });

  it('says so when the file is not MusicXML', () => {
    expect(() => readMusicXml('<html></html>', 'x')).toThrow(/MusicXML/);
    expect(() => readMusicXml('not xml', 'x')).toThrow(/MusicXML/);
  });
});
