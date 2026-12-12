import { parseScore, serializeScore, type Score } from './model';

/**
 * A copy of the open score in the browser (IndexedDB). iPad Safari reloads a tab that
 * was in the background, and the copy brings the unsaved strokes back. It is a safety
 * net: the browser can delete it, and the saved file stays the real copy.
 */
export type Draft = { score: Score; dirty: boolean };

const DB_NAME = 'enerscore';
const STORE = 'draft';
const KEY = 'current';   // one draft only

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function withStore<T>(idb: IDBFactory, mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const open = idb.open(DB_NAME, 1);
  open.onupgradeneeded = () => open.result.createObjectStore(STORE);
  const db = await request(open);
  try {
    const tx = db.transaction(STORE, mode);
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
    const result = await request(run(tx.objectStore(STORE)));
    await done;
    return result;
  } finally {
    db.close();
  }
}

export async function writeDraft(draft: Draft, idb: IDBFactory = indexedDB): Promise<void> {
  const record = { score: serializeScore(draft.score), dirty: draft.dirty };
  await withStore(idb, 'readwrite', store => store.put(record, KEY));
}

/** The stored draft, or null when there is none or it cannot be read. */
export async function readDraft(idb: IDBFactory = indexedDB): Promise<Draft | null> {
  try {
    const record = await withStore<{ score: string; dirty: boolean } | undefined>(idb, 'readonly', store => store.get(KEY));
    if (!record) return null;
    return { score: parseScore(record.score), dirty: record.dirty !== false };
  } catch {
    return null;
  }
}

export async function clearDraft(idb: IDBFactory = indexedDB): Promise<void> {
  await withStore(idb, 'readwrite', store => store.delete(KEY));
}

/** Writes the draft a short time after the last change, so a burst of changes is one write. */
export class DraftSaver {
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly source: () => Draft | null,
    private readonly write: (draft: Draft) => Promise<void> = writeDraft,
    private readonly delayMs = 1000,
  ) {}

  schedule(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), this.delayMs);
  }

  /** Writes now. Used when the page becomes hidden, because the browser may not give more time. */
  async flush(): Promise<void> {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    const draft = this.source();
    if (!draft) return;
    try {
      await this.write(draft);
    } catch {
      // The browser refused the write (private mode, storage full). The app works without a draft.
    }
  }
}
