import { describe, expect, it } from 'vitest';
import { chordName, placedChords } from './chords';
import { findIRealLinks, irealChord, readIReal, scramble } from './ireal';
import { layout } from './layout';

/** An irealb link as iReal Pro shares it: URL-encoded, with the music scrambled. */
function link(songs: { title: string; key: string; music: string }[], playlist?: string): string {
  const parts = songs.map(s => [s.title, 'Composer Name', '', 'Medium Swing', s.key, '', `1r34LbKcu7${scramble(s.music)}`, '', '0', '0'].join('='));
  if (playlist) parts.push(playlist);
  return `irealb://${encodeURIComponent(parts.join('==='))}`;
}

const BLUES = '{*AT44C7XyQ|F7XyQ|C7XyQ|C7XyQ|F7XyQ|F7XyQ|C7XyQ|A-7 D7LZG7XyQ|N1C7 A7XyQ|D-7 G7XyQ}|N2C^7XyQ|C6XyQZ';

describe('irealChord', () => {
  it('names iReal Pro chords the usual way', () => {
    const cases: [string, string][] = [
      ['C', 'C'], ['C^7', 'Cmaj7'], ['C^', 'Cmaj7'], ['D-7', 'Dm7'], ['Bh7', 'Bm7♭5'], ['Bh', 'Bm7♭5'], ['Eo7', 'Edim7'],
      ['Ab7b9', 'A♭7♭9'], ['F#-7b5', 'F♯m7♭5'], ['G7sus', 'G7sus4'], ['C69', 'C6/9'], ['C-^7', 'Cm(maj7)'],
      ['Bb^7#11', 'B♭maj7♯11'], ['G7alt', 'G7alt'], ['D13#11', 'D13♯11'], ['C/E', 'C/E'], ['Bb-7/Ab', 'B♭m7/A♭'], ['C+', 'Caug'],
    ];
    for (const [ireal, name] of cases) expect(chordName(irealChord(ireal)!)).toBe(name);
  });

  it('reads no chord from an invisible root or something else', () => {
    expect(irealChord('W/G')).toBeNull();
    expect(irealChord('x')).toBeNull();
  });
});

describe('readIReal', () => {
  const [score] = readIReal(link([{ title: 'Blues in C', key: 'C', music: BLUES }]));
  const chords = placedChords(score.pages[0].strokes);
  const systems = layout(score, 0).systems;

  it('makes a score named after the song, with the time and key of the chart', () => {
    expect(score.name).toBe('Blues in C');
    expect(score.pages[0].lines?.[0]).toMatchObject({ time: '4/4' });
    expect(score.pages[0].lines?.[0]?.key).toBeUndefined();   // C major has no sharps or flats
  });

  it('writes the chords of each bar, in order, above the stave', () => {
    expect(chords.map(chordName)).toEqual(['C7', 'F7', 'C7', 'C7', 'F7', 'F7', 'C7', 'Am7', 'D7', 'G7', 'C7', 'A7', 'Dm7', 'G7', 'Cmaj7', 'C6']);
    // Each line's chords sit above its own stave.
    for (const [i, c] of chords.entries()) {
      const sys = systems.find(t => c.y < t.top && c.y > t.top - 12)!;
      expect(sys, `chord ${i}`).toBeTruthy();
    }
    // Two chords in a bar: the second is in the bar's second half.
    const am = chords[7];
    const d7 = chords[8];
    const bar = systems[1].bars[3];
    expect(am.x).toBeGreaterThanOrEqual(bar.x0);
    expect(d7.x).toBeGreaterThan((bar.x0 + bar.x1) / 2 - 2);
  });

  it('keeps the repeats and the 1st and 2nd endings', () => {
    const bars = [...systems[0].bars, ...systems[1].bars, ...systems[2].bars, ...systems[3].bars];
    expect(bars).toHaveLength(13);
    expect(bars[0].repeatStart).toBe(true);
    expect(bars[10].repeatEnd).toBe(true);
    expect(bars.map(b => b.volta)).toEqual([null, null, null, null, null, null, null, null, null, 1, 1, 2, 2]);
  });

  it('reads every song of a playlist, and the key of each', () => {
    const scores = readIReal(link([{ title: 'One', key: 'Eb', music: '{*AT44Eb^7XyQ|Ab7XyQZ' }, { title: 'Two', key: 'F-', music: '[T34F-7XyQ|Bb7XyQZ' }], 'My list'));
    expect(scores.map(s => s.name)).toEqual(['One', 'Two']);
    expect(scores[0].pages[0].lines?.[0]).toMatchObject({ key: -3, time: '4/4', bars: 2 });
    expect(scores[1].pages[0].lines?.[0]).toMatchObject({ key: -4, time: '3/4' });
  });

  it('repeats the previous bar for an x', () => {
    const [s] = readIReal(link([{ title: 'R', key: 'C', music: '[T44D-7 G7XyQ|KclLZC^7XyQZ' }]));
    expect(placedChords(s.pages[0].strokes).map(chordName)).toEqual(['Dm7', 'G7', 'Dm7', 'G7', 'Cmaj7']);
  });

  it('keeps a bar with no chord, where the chord goes on', () => {
    const [s] = readIReal(link([{ title: 'E', key: 'C', music: '[T44C^7XyQ|XyQ|D-7XyQ|G7XyQZ' }]));
    expect(layout(s, 0).systems[0].bars).toHaveLength(4);
    expect(placedChords(s.pages[0].strokes).map(chordName)).toEqual(['Cmaj7', 'Dm7', 'G7']);
    const [, dm] = placedChords(s.pages[0].strokes);
    expect(dm.x).toBeGreaterThan(layout(s, 0).systems[0].bars[2].x0);   // in the third bar, not the second
  });

  it('repeats the previous two bars for an r', () => {
    const [s] = readIReal(link([{ title: 'R2', key: 'C', music: '[T44CXyQ|DXyQ|rXyQ|XyQ|EXyQZ' }]));
    expect(placedChords(s.pages[0].strokes).map(chordName)).toEqual(['C', 'D', 'C', 'D', 'E']);
    expect(layout(s, 0).systems[1].bars).toHaveLength(1);
  });

  it('finds the links in an HTML page that iReal Pro exports', () => {
    const html = `<html><body><a href="${link([{ title: 'A', key: 'C', music: '[T44CXyQZ' }])}">A</a> <a href="https://example.com">x</a></body></html>`;
    expect(findIRealLinks(html)).toHaveLength(1);
    expect(readIReal(html).map(s => s.name)).toEqual(['A']);
  });

  it('says so when there is no iReal Pro song', () => {
    expect(() => readIReal('<html>nothing</html>')).toThrow(/iReal Pro/);
  });
});
