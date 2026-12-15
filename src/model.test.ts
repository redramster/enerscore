import { describe, expect, it } from 'vitest';
import { createPdfScore, createScore, fileName, parseScore, parseScoreFile, serializeScore } from './model';

describe('createScore', () => {
  it('defaults to one stave, four bars per line and one empty page', () => {
    const s = createScore('Prelude');
    expect(s).toEqual({ version: 1, name: 'Prelude', arrangement: 'single', barsPerLine: 4, pages: [{ strokes: [] }] });
  });

  it('keeps the chosen arrangement and bars per line', () => {
    const s = createScore('Duet', 'piano', 3);
    expect(s.arrangement).toBe('piano');
    expect(s.barsPerLine).toBe(3);
  });
});

describe('serializeScore and parseScore', () => {
  it('give the same score back', () => {
    const s = createScore('Étude', 'piano', 5);
    s.pages[0].strokes.push({ width: 0.6, points: [10, 20, 30.5, 40.25] });
    s.pages.push({ strokes: [{ width: 1, points: [1, 2] }] });
    expect(parseScore(serializeScore(s))).toEqual(s);
  });

  it('round coordinates to 0.01 mm', () => {
    const s = createScore('A');
    s.pages[0].strokes.push({ width: 0.6, points: [10.123456, 20.987654] });
    expect(parseScore(serializeScore(s)).pages[0].strokes[0].points).toEqual([10.12, 20.99]);
  });
});

describe('parseScore', () => {
  it('rejects text that is not JSON', () => {
    expect(() => parseScore('not json')).toThrow(/not a score file/i);
  });

  it('rejects JSON that is not a version 1 score', () => {
    expect(() => parseScore('{"version":2,"name":"x","pages":[{}]}')).toThrow(/not a score file/i);
    expect(() => parseScore('[]')).toThrow(/not a score file/i);
  });

  it('rejects a score without a name or without pages', () => {
    expect(() => parseScore('{"version":1,"name":" ","pages":[{}]}')).toThrow(/no name/i);
    expect(() => parseScore('{"version":1,"name":"x","pages":[]}')).toThrow(/no pages/i);
  });

  it('repairs settings that are out of range and drops broken strokes', () => {
    const s = parseScore(JSON.stringify({
      version: 1, name: 'x', arrangement: 'organ', barsPerLine: 99,
      pages: [{ strokes: [{ width: 0.6, points: [1, 2, 3] }, { width: -1, points: [1, 2] }, { points: ['a', 2] }] }],
    }));
    expect(s.arrangement).toBe('single');
    expect(s.barsPerLine).toBe(16);
    expect(s.pages[0].strokes).toEqual([{ width: 0.6, points: [1, 2] }]);
  });
});

describe('fileName', () => {
  it('uses the score name and replaces characters that file systems refuse', () => {
    expect(fileName(createScore('Sonata: No. 1/2'))).toBe('Sonata_ No. 1_2.score.json');
  });
});

describe('line options in the file', () => {
  it('keeps the options of each line through a save and load', () => {
    const s = createScore('A');
    s.pages[0].lines = [null, { bars: 3, time: '3/4', key: -2, bar: [{ repeatStart: true }, {}, { repeatEnd: true, volta: 1 }] }];
    expect(parseScore(serializeScore(s)).pages[0].lines).toEqual(s.pages[0].lines);
  });

  it('writes no lines for a page without options, so old files stay the same', () => {
    const s = createScore('A');
    s.pages[0].lines = [null, { bar: [{}, {}] }];
    expect(JSON.parse(serializeScore(s)).pages[0].lines).toBeUndefined();
  });

  it('leaves out options that a file has wrong', () => {
    const text = JSON.stringify({ version: 1, name: 'A', arrangement: 'single', barsPerLine: 4, pages: [{ strokes: [], lines: [{ bars: 99, time: '7/3', bar: [{ repeatStart: 'yes', volta: 9 }, { repeatEnd: true }] }] }] });
    expect(parseScore(text).pages[0].lines).toEqual([{ bar: [{}, { repeatEnd: true }] }]);
  });
});

describe('PDF scores', () => {
  it('has a page for each PDF page and keeps the PDF file through a save', () => {
    const score = createPdfScore('Autumn Leaves', 'file-1', 3);
    expect(score.pages).toHaveLength(3);
    const back = parseScore(serializeScore(score));
    expect(back.pdf).toEqual({ file: 'file-1' });
    expect(back.pages).toHaveLength(3);
    expect(parseScore(serializeScore(createScore('Plain'))).pdf).toBeUndefined();
  });
});

describe('PDF staffs and the music tools switch', () => {
  it('keep the found staffs of each page and the switch through a save', () => {
    const score = createPdfScore('P', 'f', 3);
    score.pages[0].staves = [{ top: 30.123, space: 1.8, x0: 15, x1: 190 }];
    score.pages[1].staves = [];
    score.pdf!.tools = false;
    const back = parseScore(serializeScore(score));
    expect(back.pages[0].staves).toEqual([{ top: 30.12, space: 1.8, x0: 15, x1: 190 }]);
    expect(back.pages[1].staves).toEqual([]);
    expect(back.pages[2].staves).toBeUndefined();
    expect(back.pdf).toEqual({ file: 'f', tools: false });
  });
});

describe('a score file that carries its PDF', () => {
  it('keeps the PDF bytes through a save and a read', () => {
    const score = createPdfScore('P', 'f', 1);
    const bytes = new Uint8Array(70000).map((_, i) => (i * 7) % 256);
    const { score: back, pdfData } = parseScoreFile(serializeScore(score, bytes));
    expect(back.pdf?.file).toBe('f');
    expect(pdfData).toEqual(bytes);
  });

  it('has no PDF bytes for a plain score or a PDF score without them', () => {
    expect(parseScoreFile(serializeScore(createScore('S'))).pdfData).toBeNull();
    expect(parseScoreFile(serializeScore(createPdfScore('P', 'f', 1))).pdfData).toBeNull();
  });
});

describe('typed texts in the file', () => {
  it('keeps the texts of a page, and leaves the key out when a page has none', () => {
    const s = createScore('T');
    s.pages[0].texts = [{ x: 10.123, y: 20, size: 5, text: 'Rit.\nשקט' }];
    s.pages.push({ strokes: [] });
    const text = serializeScore(s);
    const back = parseScore(text);
    expect(back.pages[0].texts).toEqual([{ x: 10.12, y: 20, size: 5, text: 'Rit.\nשקט' }]);
    expect(back.pages[1].texts).toBeUndefined();
    expect(JSON.parse(text).pages[1].texts).toBeUndefined();
  });

  it('drops a text that is empty or has no place or size', () => {
    const data = JSON.parse(serializeScore(createScore('T')));
    data.pages[0].texts = [{ x: 1, y: 2, size: 5, text: '  ' }, { x: 'a', y: 2, size: 5, text: 'A' }, { x: 1, y: 2, size: 0, text: 'B' }, { x: 1, y: 2, size: 5, text: 'C' }];
    expect(parseScore(JSON.stringify(data)).pages[0].texts).toEqual([{ x: 1, y: 2, size: 5, text: 'C' }]);
  });
});
