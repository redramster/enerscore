import { describe, expect, it } from 'vitest';
import { checkPdf, fitPage, importReport, MAX_PDF_BYTES, pdfName } from './pdfdoc';

const bytes = (text: string, size = text.length) => {
  const out = new Uint8Array(size);
  out.set(new TextEncoder().encode(text));
  return out.buffer;
};

describe('PDF import checks', () => {
  it('takes a PDF up to 5 MB', () => {
    expect(checkPdf(bytes('%PDF-1.7\n'))).toBeNull();
    expect(checkPdf(bytes('\n\n%PDF-1.4'))).toBeNull();
    expect(checkPdf(bytes('%PDF-1.7', MAX_PDF_BYTES))).toBeNull();
  });

  it('refuses a larger file and a file that is not a PDF', () => {
    expect(checkPdf(bytes('%PDF-1.7', MAX_PDF_BYTES + 1))).toMatch(/up to 5 MB/);
    expect(checkPdf(bytes('{"version":1}'))).toBe('This file is not a PDF.');
  });

  it('names the score after the file', () => {
    expect(pdfName('Autumn Leaves.PDF')).toBe('Autumn Leaves');
    expect(pdfName('.pdf')).toBe('PDF');
  });
});

describe('fitting a PDF page into A4', () => {
  it('fills an A4 page', () => {
    const b = fitPage(595.28, 841.89);
    expect(b.x).toBeCloseTo(0, 1);
    expect(b.y).toBeCloseTo(0, 1);
    expect(b.w).toBeCloseTo(210, 1);
  });

  it('fits a US Letter page to the width and centers it in the height', () => {
    const b = fitPage(612, 792);   // a little wider than A4 for its height
    expect(b.w).toBeCloseTo(210, 5);
    expect(b.h).toBeCloseTo(271.8, 1);
    expect(b.y).toBeCloseTo(12.6, 1);
  });

  it('fits a landscape page to the width and centers it in the height', () => {
    const b = fitPage(842, 595);
    expect(b.w).toBeCloseTo(210, 5);
    expect(b.y).toBeGreaterThan(70);
    expect(b.y + b.h / 2).toBeCloseTo(148.5, 5);
  });
});

describe('the report after importing several PDFs', () => {
  it('counts the imported PDFs', () => {
    expect(importReport(3, [])).toBe('Imported 3 PDFs.');
    expect(importReport(1, [])).toBe('Imported 1 PDF.');
  });

  it('lists each file that was not imported, with the reason', () => {
    expect(importReport(2, [{ name: 'Big.pdf', reason: 'This PDF is 7.2 MB. Enerscore imports PDFs up to 5 MB.' }])).toBe(
      'Imported 2 PDFs.\nThis file was not imported:\n• Big.pdf: This PDF is 7.2 MB. Enerscore imports PDFs up to 5 MB.',
    );
    expect(importReport(0, [{ name: 'a.txt', reason: 'This file is not a PDF.' }, { name: 'b.pdf', reason: 'Broken.' }])).toBe(
      'No PDF was imported.\nThese files were not imported:\n• a.txt: This file is not a PDF.\n• b.pdf: Broken.',
    );
  });
});
