import { describe, expect, it } from 'vitest';
import { cleanText, moveText, putText, textAt, textBox, TEXT_LINE } from './texts';

/** Every character is half the font size wide. */
const measure = (line: string) => line.length * 0.5;
const A = { x: 20, y: 30, size: 4, text: 'Slowly' };

describe('typed texts', () => {
  it('has a box as wide as its longest line and as tall as its lines', () => {
    expect(textBox({ ...A, text: 'ab\nabcd' }, measure)).toEqual({ x0: 20, y0: 30, x1: 28, y1: 30 + 2 * TEXT_LINE * 4 });
  });

  it('is found under a tap on it or just beside it, and the top one first', () => {
    const B = { ...A, x: 22 };
    expect(textAt([A], 25, 32, measure)).toBe(0);
    expect(textAt([A], 19, 29, measure)).toBe(0);
    expect(textAt([A], 60, 32, measure)).toBeNull();
    expect(textAt([A, B], 25, 32, measure)).toBe(1);
    expect(textAt(undefined, 25, 32, measure)).toBeNull();
  });

  it('keeps typed text without empty lines or spaces around it', () => {
    expect(cleanText('\n \nRit.\r\nmolto  \n\n')).toBe('Rit.\nmolto');
    expect(cleanText('   ')).toBe('');
  });

  it('puts a new text at the end, and an edited one back in its place', () => {
    const B = { ...A, text: 'B' };
    expect(putText([A], null, B)).toEqual([A, B]);
    expect(putText([B], 0, { ...A, text: ' Slowly \n' })).toEqual([A, B]);
  });

  it('leaves out a text with no letters', () => {
    expect(putText([A], null, { ...A, text: ' \n ' })).toEqual([A]);
    expect(putText([A], 1, { ...A, text: '' })).toEqual([A]);
  });

  it('moves one text', () => {
    const B = { ...A, text: 'B' };
    expect(moveText([A, B], 1, 2, -3)).toEqual([A, { ...B, x: 22, y: 27 }]);
  });
});
