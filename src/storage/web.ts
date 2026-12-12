import { fileName, parseScore, serializeScore, type Score } from '../model';

/**
 * Save and open for the web site: a file download and a file picker. On iPad the
 * download lands in the Files app. The browser cannot overwrite a file silently and
 * does not report whether the user finished the download.
 */
export function saveScoreFile(score: Score): void {
  downloadBlob(new Blob([serializeScore(score)], { type: 'application/json' }), fileName(score));
}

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
export function pickScoreFile(): Promise<Score | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.style.display = 'none';
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      input.remove();
      if (!file) return resolve(null);
      try {
        resolve(parseScore(await file.text()));
      } catch (err) {
        reject(err);
      }
    });
    input.addEventListener('cancel', () => {
      input.remove();
      resolve(null);
    });
    document.body.appendChild(input);   // iPad Safari ignores a click on an input that is not in the page
    input.click();
  });
}
