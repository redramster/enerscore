import { parseScoreFile, type Score } from '../model';
import { irealPlaylistName, isIReal, readIReal } from '../ireal';
import { readMusicXml, unzipMxl } from '../musicxml';

/**
 * Files for the web site: a download and a file picker. The browser cannot write
 * a file silently and does not report whether the user finished the download.
 */
export function downloadBlob(blob: Blob, name: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // The download reads the blob after the click returns, so the address must live for a while.
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
}

/** Lets the user pick a score file. Resolves with null when the user cancels. Rejects when the file is not a score. */
/** The scores of a picked file, and the name of the playlist they came in, if any. */
/** pdfData: the PDF that a score file of a PDF carries (one score only). */
export type Imported = { scores: Score[]; playlist: string | null; pdfData?: Uint8Array };

/** Asks the user for a file of these types; null when the user cancels. */
export async function pickFile(accept: string): Promise<File | null> {
  return (await pickFiles(accept, false))[0] ?? null;
}

/** Asks the user for files of these types, several when `multiple` is true; empty when the user cancels. */
export function pickFiles(accept: string, multiple = true): Promise<File[]> {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.style.display = 'none';
    input.addEventListener('change', () => {
      const files = [...(input.files ?? [])];
      input.remove();
      resolve(files);
    });
    input.addEventListener('cancel', () => {
      input.remove();
      resolve([]);
    });
    document.body.appendChild(input);   // iPad Safari ignores a click on an input that is not in the page
    input.click();
  });
}

export async function pickScoreFile(): Promise<Imported | null> {
  // iPad Safari turns this list into file types. With no list it also offers the camera
    // and the photo library. It knows no type for .musicxml, so a list of only score and
    // MusicXML types greys those files out; application/octet-stream (any data file) lets
    // them through without offering photos. readScoreFile tells what the picked file is.
  const file = await pickFile(
    [
      '.json', '.musicxml', '.mxl', '.xml', '.html', '.htm', '.txt',
      'application/json', 'application/xml', 'text/xml', 'application/zip', 'text/html', 'text/plain',
      'application/vnd.recordare.musicxml+xml', 'application/vnd.recordare.musicxml',
      'application/octet-stream',
    ].join(','),
  );
  return file ? readScoreFile(file) : null;
}

const one = (score: Score): Imported => ({ scores: [score], playlist: null });

/**
 * The scores in a picked file: an Enerscore score file, a MusicXML file, a compressed
 * MusicXML (.mxl) file, or iReal Pro songs (an exported HTML page or a text with
 * irealb:// links), which can be many.
 */
export async function readScoreFile(file: File): Promise<Imported> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  // A zip file starts with "PK".
  if (/\.mxl$/i.test(file.name) || (bytes[0] === 0x50 && bytes[1] === 0x4b)) return one(readMusicXml(unzipMxl(bytes), file.name));
  const text = new TextDecoder().decode(bytes);
  if (isIReal(text)) {
    // Several songs are a playlist: by its own name, or else by the file's name.
    const scores = readIReal(text);
    const playlist = scores.length > 1 ? (irealPlaylistName(text) ?? file.name.replace(/\.[^.]+$/, '')) : null;
    return { scores, playlist };
  }
  if (/\.(musicxml|xml)$/i.test(file.name) || text.trimStart().startsWith('<?xml') || text.includes('<score-partwise')) return one(readMusicXml(text, file.name));
  let parsed: ReturnType<typeof parseScoreFile>;
  try {
    parsed = parseScoreFile(text);
  } catch {
    throw new Error('Choose an Enerscore score file (.json), a MusicXML file (.musicxml, .xml, .mxl) or an iReal Pro song (.html).');
  }
  if (parsed.score.pdf && !parsed.pdfData) throw new Error('This score file is of a PDF but does not hold the PDF.');
  return { ...one(parsed.score), ...(parsed.pdfData ? { pdfData: parsed.pdfData } : {}) };
}
