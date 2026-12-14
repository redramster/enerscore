import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PAGE_H, PAGE_W, type PdfStaff } from './model';
import { detectStaffs } from './staffs';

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

/** The message after importing several PDFs: how many came in, and which files did not and why. */
export function importReport(added: number, skipped: { name: string; reason: string }[]): string {
  const head = added === 0 ? 'No PDF was imported.' : `Imported ${added} PDF${added === 1 ? '' : 's'}.`;
  if (!skipped.length) return head;
  return [head, `${skipped.length === 1 ? 'This file was' : 'These files were'} not imported:`, ...skipped.map(s => `• ${s.name}: ${s.reason}`)].join('\n');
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
    // wasmUrl: where pdf.js finds its image decoders (see pdfjsWasm in vite.config.ts).
    const wasmUrl = new URL(`${import.meta.env.BASE_URL}pdfjs-wasm/`, location.href).href;
    const doc = await lib.getDocument({ data: new Uint8Array(data.slice(0)), wasmUrl }).promise;
    return new PdfPages(doc);
  } catch {
    throw new Error('This PDF cannot be read. It may be damaged or protected by a password.');
  }
}

type Rendered = { width: number; image: HTMLCanvasElement; box: Box };

/** Pixels per mm for staff detection: a 2 mm line gap is 16 pixels, and an A4 page is about 4 million pixels. */
const DETECT_PX = 8;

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

  /**
   * Page `index` as a JPEG at `pxPerMm` pixels per mm of the A4 page, and where it sits on
   * the A4 page, for an exported PDF. Apart from the screen drawings.
   */
  async jpeg(index: number, pxPerMm: number): Promise<{ jpeg: string; box: Box }> {
    const page = await this.doc.getPage(index + 1);
    const base = page.getViewport({ scale: 1 });
    const box = fitPage(base.width, base.height);
    const viewport = page.getViewport({ scale: (pxPerMm * box.w) / base.width });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport }).promise;
    return { jpeg: canvas.toDataURL('image/jpeg', 0.85), box };
  }

  /**
   * The five-line staffs on page `index`, in page units (mm on the A4 page). The page is
   * drawn in grey at DETECT_PX pixels per mm for this, apart from the screen drawings.
   * A tilted page gives none (see detectStaffs).
   */
  async findStaffs(index: number): Promise<PdfStaff[]> {
    const page = await this.doc.getPage(index + 1);
    const base = page.getViewport({ scale: 1 });
    const box = fitPage(base.width, base.height);
    const viewport = page.getViewport({ scale: (DETECT_PX * box.w) / base.width });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport }).promise;
    const rgba = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
    const grey = new Uint8Array(canvas.width * canvas.height);
    for (let i = 0; i < grey.length; i++) grey[i] = (rgba[4 * i] * 3 + rgba[4 * i + 1] * 6 + rgba[4 * i + 2]) / 10;
    const { staffs } = detectStaffs({ width: canvas.width, height: canvas.height, data: grey }, DETECT_PX);
    return staffs.map(s => ({ top: box.y + s.top, space: s.space, x0: box.x + s.x0, x1: box.x + s.x1 }));
  }

  destroy(): void {
    this.rendered.clear();
    void this.doc.loadingTask.destroy();
  }
}
