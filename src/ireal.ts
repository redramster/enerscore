/**
 * Reads iReal Pro songs into scores. iReal Pro shares a song or a playlist as an
 * irealb:// link (copied, or in the HTML page it exports). The link holds, per song, the
 * title, the key and the chart, scrambled in 50-character blocks. Each song becomes a
 * score of empty staves with its chord names above them, four bars per line, with its
 * time signature, key signature, repeats and 1st and 2nd endings as line options.
 * Rehearsal marks, codas, segnos, text and the style are not read.
 */
import { chordStrokes, type Accidental, type Chord, type Root } from './chords';
import { layout, STAVE_SPACE as S } from './layout';
import { createScore, TIME_SIGNATURES, type BarOptions, type LineOptions, type Score } from './model';

const BARS_PER_LINE = 4;
const MUSIC_PREFIX = '1r34LbKcu7';

/** iReal Pro's scramble of a 50-character block: it swaps characters 0-4 and 10-23 with their mirror places. It undoes itself. */
function swap50(block: string): string {
  const a = block.split('');
  for (let i = 0; i < 5; i++) [a[i], a[49 - i]] = [a[49 - i], a[i]];
  for (let i = 10; i < 24; i++) [a[i], a[49 - i]] = [a[49 - i], a[i]];
  return a.join('');
}

/** Scrambles or unscrambles a chart: every full 50-character block, except a last one with fewer than 2 characters after it. */
export function scramble(music: string): string {
  let out = '';
  let rest = music;
  while (rest.length > 51) {
    const block = rest.slice(0, 50);
    rest = rest.slice(50);
    out += rest.length < 2 ? block : swap50(block);
  }
  return out + rest;
}

/** The irealb:// and irealbook:// links in a text, such as the HTML page that iReal Pro exports. */
export function findIRealLinks(text: string): string[] {
  return [...text.matchAll(/ireal(?:b|book):\/\/[^"'\s<>]+/g)].map(m => m[0]);
}

export function isIReal(text: string): boolean {
  return findIRealLinks(text).length > 0;
}

// ---------------------------------------------------------------- chords

/** iReal Pro chord qualities with their usual names. Others keep their text, with b and # as ♭ and ♯. */
const QUALITIES: Record<string, string> = {
  '^': 'maj7', '^7': 'maj7', '^9': 'maj9', '^13': 'maj13', '^7#11': 'maj7♯11', '^9#11': 'maj9♯11', '^7#5': 'maj7♯5',
  '-': 'm', '-^7': 'm(maj7)', '-^9': 'm(maj9)', '-69': 'm6/9', '-7b5': 'm7♭5',
  h: 'm7♭5', h7: 'm7♭5', h9: 'm9♭5', o: 'dim', o7: 'dim7', '+': 'aug', '69': '6/9',
  sus: 'sus4', '7sus': '7sus4', '9sus': '9sus4', '13sus': '13sus4', '7b9sus': '7♭9sus4', '7b13sus': '7♭13sus4', '7susadd3': '7sus4add3',
};

const accidentalOf = (s: string): Accidental => (s === 'b' ? '♭' : s === '#' ? '♯' : '');

/** A chord name from iReal Pro chord text, such as "Bb-7/Ab". Null for an invisible root (W) or text that is no chord. */
export function irealChord(text: string): Chord | null {
  const m = /^([A-G])([b#]?)([^/]*)(?:\/([A-G])([b#]?))?$/.exec(text);
  if (!m) return null;
  const [, root, acc, quality, bass, bassAcc] = m;
  let suffix = QUALITIES[quality];
  if (suffix === undefined) suffix = quality.replace(/^-/, 'm').replace(/\^/g, 'maj').replace(/b/g, '♭').replace(/#/g, '♯');
  const chord: Chord = { root: root as Root, accidental: accidentalOf(acc), suffix };
  if (bass) chord.bass = { root: bass as Root, accidental: accidentalOf(bassAcc) };
  return chord;
}

// ---------------------------------------------------------------- chart

interface Bar {
  chords: Chord[];
  repeatStart: boolean;
  repeatEnd: boolean;
  volta: number | null;
  time: string | null;
}

const TIMES: Record<string, string> = { '44': '4/4', '34': '3/4', '24': '2/4', '54': '5/4', '68': '6/8', '12': '12/8', '22': '2/2' };

/**
 * The bars of a chart: its chords, repeats, endings and time signatures. A bar is the
 * text between two bar lines. A bar with no chord keeps the chord before it, so it
 * stays a bar.
 */
function readChart(music: string): Bar[] {
  const s = music.replace(/XyQ/g, '   ').replace(/LZ/g, ' |').replace(/Kcl/g, '| x');
  const bars: Bar[] = [];
  const fresh = (): Bar => ({ chords: [], repeatStart: false, repeatEnd: false, volta, time: null });
  let volta: number | null = null;
  let bar = fresh();
  /** Text was read since the last bar line, so a bar line ends a bar. */
  let content = false;
  /** The text before the first bar line is not a bar. */
  let started = false;
  /** The second bar of an "r" (repeat the last two bars): its chords, and the place of the bar they go to. */
  let fill: { chords: Chord[]; at: number } | null = null;
  const close = () => {
    if (started && content) {
      if (fill && bars.length === fill.at) {
        if (!bar.chords.length) bar.chords = fill.chords;
        fill = null;
      }
      bars.push(bar);
      bar = fresh();
    }
    content = false;
    started = true;
  };
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    const rest = s.slice(i);
    if ('|[]{}Z'.includes(c)) {
      if (c === '}') bar.repeatEnd = true;
      close();
      if (c === 'Z') break;   // the final bar line
      if (c === '{') bar.repeatStart = true;
      // An ending lasts until its repeat sign, or until the end of the section.
      if ((c === '}' && volta === 1) || c === ']' || c === '[') volta = null;
      bar.volta = volta;
      i++;
      continue;
    }
    content = true;
    if (c === 'T' && /^T\d\d/.test(rest)) {
      bar.time = TIMES[rest.slice(1, 3)] ?? null;
      i += 3;
      continue;
    }
    if (c === 'N' && /^N\d/.test(rest)) {
      const n = Number(rest[1]);
      volta = n >= 1 && n <= 3 ? n : null;
      bar.volta = volta;
      i += 2;
      continue;
    }
    if (c === '*') { i += 2; continue; }   // a rehearsal mark, such as *A
    if (c === '<') { const end = s.indexOf('>', i); i = end < 0 ? s.length : end + 1; continue; }   // text
    if (c === '(') { const end = s.indexOf(')', i); i = end < 0 ? s.length : end + 1; continue; }   // an alternative chord
    if (c === 'x') {   // the previous bar again
      bar.chords.push(...(bars[bars.length - 1]?.chords ?? []));
      i++;
      continue;
    }
    if (c === 'r') {   // the previous two bars again, over this bar and the next
      bar.chords.push(...(bars[bars.length - 2]?.chords ?? []));
      fill = { chords: bars[bars.length - 1]?.chords ?? [], at: bars.length + 1 };
      i++;
      continue;
    }
    const chord = /^([A-GW][b#]?[^\s,|[\]{}()<>*ZNT]*(?:\/[A-G][b#]?)?)/.exec(rest);
    if (chord && /[A-GW]/.test(c)) {
      const named = irealChord(chord[1]);
      if (named) bar.chords.push(named);
      i += chord[1].length;
      continue;
    }
    i++;   // spaces, commas, n (no chord), p (slash), s and l (size), Q, S, Y, U, f
  }
  close();
  return bars;
}

// ---------------------------------------------------------------- song

/** Major keys as sharps (+) or flats (-). A minor key is read as its relative major. */
const MAJOR: Record<string, number> = { C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, 'F#': 6, 'C#': 7, F: -1, Bb: -2, Eb: -3, Ab: -4, Db: -5, Gb: -6, Cb: -7 };
const MINOR: Record<string, number> = { A: 0, E: 1, B: 2, 'F#': 3, 'C#': 4, 'G#': 5, 'D#': 6, 'A#': 7, D: -1, G: -2, C: -3, F: -4, Bb: -5, Eb: -6, Ab: -7 };

function keyOf(key: string): number {
  const minor = key.endsWith('-');
  const tonic = minor ? key.slice(0, -1) : key;
  return (minor ? MINOR : MAJOR)[tonic] ?? 0;
}

function songScore(fields: string[]): Score | null {
  const musicIndex = fields.findIndex(f => f.startsWith(MUSIC_PREFIX));
  const plain = musicIndex < 0 ? fields.findIndex((f, i) => i > 0 && /[|[{]/.test(f)) : -1;
  if (musicIndex < 0 && plain < 0) return null;
  const music = musicIndex >= 0 ? scramble(fields[musicIndex].slice(MUSIC_PREFIX.length)) : fields[plain];
  const title = fields[0].trim() || 'iReal Pro song';
  const keyField = fields.find((f, i) => i > 0 && /^[A-G][b#]?-?$/.test(f)) ?? 'C';
  const key = keyOf(keyField);

  const bars = readChart(music);
  const score = createScore(title, 'single', BARS_PER_LINE);
  let pageIndex = 0;
  let line = 0;
  let lastTime: string | null = null;
  for (let start = 0; start < bars.length; start += BARS_PER_LINE) {
    if (line >= layout(score, pageIndex).systems.length) {
      score.pages.push({ strokes: [] });
      pageIndex++;
      line = 0;
    }
    const group = bars.slice(start, start + BARS_PER_LINE);
    const options: LineOptions = {};
    if (group.length < BARS_PER_LINE) options.bars = group.length;
    if (key) options.key = key;
    const time = group.find(b => b.time)?.time ?? null;
    if (time && time !== lastTime && (TIME_SIGNATURES as readonly string[]).includes(time)) options.time = time;
    if (time) lastTime = time;
    options.bar = group.map((b): BarOptions => ({
      ...(b.repeatStart ? { repeatStart: true } : {}),
      ...(b.repeatEnd ? { repeatEnd: true } : {}),
      ...(b.volta ? { volta: b.volta } : {}),
    }));
    const page = score.pages[pageIndex];
    const lines = page.lines ?? [];
    while (lines.length < line) lines.push(null);
    lines[line] = options;
    page.lines = lines;

    // The chords of a bar share it evenly: one at its start, two at its start and middle, and so on.
    const sys = layout(score, pageIndex).systems[line];
    const baseline = sys.top - 1.5 * S - (group.some(b => b.volta) ? 4.5 : 0);
    group.forEach((b, k) => {
      const { x0, x1 } = sys.bars[k];
      const inner = x1 - x0 - 2.5;
      b.chords.forEach((chord, n) => page.strokes.push(...chordStrokes(chord, x0 + 1.2 + (n * inner) / b.chords.length, baseline)));
    });
    line++;
  }
  return score;
}

/** The decoded body of each iReal Pro link in a text. */
function linkBodies(text: string): string[] {
  return findIRealLinks(text).map(link => {
    const body = link.replace(/^ireal(?:b|book):\/\//, '');
    try {
      return decodeURIComponent(body);
    } catch {
      return body;   // Already decoded.
    }
  });
}

/** The name of the iReal Pro playlist in a text, or null. It follows the last song of a link with several songs. */
export function irealPlaylistName(text: string): string | null {
  for (const body of linkBodies(text)) {
    const parts = body.split('===');
    const last = parts[parts.length - 1].trim();
    if (parts.length > 1 && last && !last.includes('=')) return last;
  }
  return null;
}

/** The songs of an iReal Pro link, or of a text (such as an exported HTML page) with such links. */
export function readIReal(text: string): Score[] {
  const scores: Score[] = [];
  for (const body of linkBodies(text)) {
    for (const song of body.split('===')) {
      const score = songScore(song.split('='));
      if (score) scores.push(score);
    }
  }
  if (!scores.length) throw new Error('This file has no iReal Pro song in it.');
  return scores;
}
