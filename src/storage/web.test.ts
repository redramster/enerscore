// @vitest-environment jsdom
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { createPdfScore, createScore, serializeScore } from '../model';
import { scramble } from '../ireal';
import { readScoreFile } from './web';

const XML = '<score-partwise><work><work-title>Song</work-title></work><part id="P1"><measure number="1"><attributes><divisions>1</divisions></attributes><note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><type>whole</type></note></measure></part></score-partwise>';
const u8 = (t: string) => new Uint8Array([...strToU8(t)]);

describe('readScoreFile', () => {
  it('reads an Enerscore score file', async () => {
    const [s] = (await readScoreFile(new File([serializeScore(createScore('Mine'))], 'Mine.score.json'))).scores;
    expect(s.name).toBe('Mine');
  });

  it('reads a MusicXML file', async () => {
    const [s] = (await readScoreFile(new File([XML], 'song.musicxml'))).scores;
    expect(s.name).toBe('Song');
    expect(s.pages[0].strokes.length).toBeGreaterThan(0);
  });

  it('reads a compressed .mxl file', async () => {
    const zip = zipSync({ 'META-INF/container.xml': u8('<container><rootfiles><rootfile full-path="song.xml"/></rootfiles></container>'), 'song.xml': u8(XML) });
    const [s] = (await readScoreFile(new File([new Uint8Array(zip)], 'song.mxl'))).scores;
    expect(s.name).toBe('Song');
  });

  it('reads every song of an iReal Pro playlist page', async () => {
    const song = (title: string) => [title, 'X', '', 'Swing', 'C', '', `1r34LbKcu7${scramble('[T44C^7XyQZ')}`].join('=');
    const html = `<html><a href="irealb://${encodeURIComponent([song('One'), song('Two'), 'List'].join('==='))}">List</a></html>`;
    const { scores, playlist } = await readScoreFile(new File([html], 'List.html'));
    expect(scores.map(s => s.name)).toEqual(['One', 'Two']);
    expect(playlist).toBe('List');
  });

  it('names an iReal Pro playlist with no name after its file, and makes no playlist for one song', async () => {
    const song = (title: string) => [title, 'X', '', 'Swing', 'C', '', `1r34LbKcu7${scramble('[T44C^7XyQZ')}`].join('=');
    const two = `irealb://${encodeURIComponent([song('One'), song('Two')].join('==='))}`;
    expect((await readScoreFile(new File([two], 'Friday gig.txt'))).playlist).toBe('Friday gig');
    const single = `irealb://${encodeURIComponent(song('One'))}`;
    expect((await readScoreFile(new File([single], 'One.txt'))).playlist).toBeNull();
  });

  it('names the files it can open when the file is something else', async () => {
    await expect(readScoreFile(new File(['hello'], 'notes.txt'))).rejects.toThrow(/MusicXML/);
  });

  it('reads a score file of a PDF with the PDF it carries, and refuses one without it', async () => {
    const pdf = createPdfScore('Song', 'f', 1);
    const bytes = new Uint8Array([37, 80, 68, 70, 45, 49]);
    const read = await readScoreFile(new File([serializeScore(pdf, bytes)], 'Song.score.json'));
    expect(read.scores[0].name).toBe('Song');
    expect(read.pdfData).toEqual(bytes);
    await expect(readScoreFile(new File([serializeScore(pdf)], 'Song.score.json'))).rejects.toThrow(/does not hold the PDF/);
  });
});
