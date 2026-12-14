import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PAGE_H, PAGE_W } from './model';

/** Notation PDFs are small. A larger file is refused, which also keeps a later Drive upload simple. */
export const MAX_PDF_BYTES = 5 * 1024 * 1024;

/** A message for the user when the file cannot be imported as a PDF, or null when it can. */
export function checkPdf(data: ArrayBuffer): string | null {
  if (data.byteLength > MAX_PDF_BYTES) {
    return `This PDF is ${(data.byteLength / 1024 / 1024).toFixed(1)} MB. Enerscore imports PDFs up to 5 MB.`;
  }
  // The PDF header can come after a few bytes of junk, so look at the start of the file.
  const head = new TextDecoder('latin1').decode(new Uint8Array(data, 0, Math.min(1024, data.byteLength)));
  return head.includes('%PDF-') ? null : 'This file is not a PDF.';
}

/** The score name for an imported file: its name without ".pdf". */
export function pdfName(fileName: string): string {
  return fileName.replace(/\.pdf$/i, '').trim() || 'PDF';
}

export type Box = { x: number; y: number; w: number; h: number };

/** Where a PDF page of this size (in any unit) goes on the A4 page: as large as fits, centered. */
export function fitPage(width: number, height: number): Box {
  const k = Math.min(PAGE_W / width, PAGE_H / height);
  const w = width * k;
  const h = height * k;
  return { x: (PAGE_W - w) / 2, y: (PAGE_H - h) / 2, w, h };
}

/**
 * pdf.js is large, so it loads on the first PDF. The legacy build runs on older iPad
 * Safari versions too. The worker reads the file off the main thread.
 */
async function pdfjs() {
  const [lib, worker] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ]);
  lib.GlobalWorkerOptions.workerSrc = worker.default;
  return lib;
}

/** Opens a PDF. Throws an Error with a message for the user when it cannot be read. */
export async function openPdf(data: ArrayBuffer): Promise<PdfPages> {
  const lib = await pdfjs();
  try {
    // pdf.js moves the bytes to its worker, so it gets a copy and the caller keeps the original.
    const doc = await lib.getDocument({ data: new Uint8Array(data.slice(0)) }).promise;
    return new PdfPages(doc);
  } catch {
    throw new Error('This PDF cannot be read. It may be damaged or protected by a password.');
  }
}

type Rendered = { width: number; image: HTMLCanvasElement; box: Box };

/** Rendered pages beyond this many are dropped, so a long PDF does not fill the iPad's memory. */
const KEEP_PAGES = 4;

/** The pages of an open PDF, drawn to canvases at the size the screen needs. */
export class PdfPages {
  private readonly rendered = new Map<number, Rendered>();
  private readonly pending = new Map<number, { width: number; done: Promise<boolean> }>();

  constructor(private readonly doc: PDFDocumentProxy) {}

  get count(): number {
    return this.doc.numPages;
  }

  /** The last drawing of the page, at any size, or null before the first one. */
  image(index: number): Rendered | null {
    return this.rendered.get(index) ?? null;
  }

  /**
   * Draws page `index` (from 0) so that the whole A4 page is `pageWidth` pixels wide.
   * Resolves true when a new drawing is ready, false when the one there is good enough.
   */
  render(index: number, pageWidth: number): Promise<boolean> {
    const width = Math.round(pageWidth);
    const have = this.rendered.get(index);
    if (have && Math.abs(have.width - width) <= 2) return Promise.resolve(false);
    const busy = this.pending.get(index);
    if (busy && busy.width === width) return busy.done;
    const done = this.draw(index, width).finally(() => {
      if (this.pending.get(index)?.done === done) this.pending.delete(index);
    });
    this.pending.set(index, { width, done });
    return done;
  }

  private async draw(index: number, width: number): Promise<boolean> {
    if (index < 0 || index >= this.doc.numPages) return false;
    const page = await this.doc.getPage(index + 1);
    const base = page.getViewport({ scale: 1 });
    const box = fitPage(base.width, base.height);
    const viewport = page.getViewport({ scale: (width / PAGE_W) * (box.w / base.width) });
    const image = document.createElement('canvas');
    image.width = Math.ceil(viewport.width);
    image.height = Math.ceil(viewport.height);
    await page.render({ canvas: image, viewport }).promise;   // pdf.js paints the white page under it
    this.rendered.delete(index);
    this.rendered.set(index, { width, image, box });
    while (this.rendered.size > KEEP_PAGES) this.rendered.delete(this.rendered.keys().next().value!);
    return true;
  }

  destroy(): void {
    this.rendered.clear();
    void this.doc.loadingTask.destroy();
  }
}
