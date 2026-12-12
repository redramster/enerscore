import { parseScore, serializeScore, type Arrangement, type Score } from './model';

/**
 * The scores that the browser keeps (IndexedDB). Every change to the open score is
 * written here, so there is no Save step. The browser can delete this storage, and
 * it exists on one device only. An exported file is the copy that survives that.
 */
export type Entry = {
  id: string;
  name: string;
  arrangement: Arrangement;
  pages: number;
  /** Time of the last change, in milliseconds. */
  updatedAt: number;
  /** Time of the last export as a score file, or null when the score was never exported. */
  exportedAt: number | null;
};
type Stored = Entry & { score: string };

const DB_NAME = 'enerscore';
const STORE = 'scores';
/** Version 1 of the database had one unsaved score in this store. */
const OLD_STORE = 'draft';

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function toStored(id: string, score: Score, updatedAt: number, exportedAt: number | null): Stored {
  return { id, name: score.name, arrangement: score.arrangement, pages: score.pages.length, updatedAt, exportedAt, score: serializeScore(score) };
}

function openDb(idb: IDBFactory): Promise<IDBDatabase> {
  const open = idb.open(DB_NAME, 2);
  open.onupgradeneeded = () => {
    const db = open.result;
    const scores = db.createObjectStore(STORE, { keyPath: 'id' });
    if (!db.objectStoreNames.contains(OLD_STORE)) return;
    const old = open.transaction!.objectStore(OLD_STORE).get('current');
    old.onsuccess = () => {
      try {
        scores.put(toStored(crypto.randomUUID(), parseScore(old.result.score), Date.now(), null));
      } catch {
        // There was no draft, or it was broken.
      }
      db.deleteObjectStore(OLD_STORE);
    };
  };
  return request(open);
}

async function withStore<T>(idb: IDBFactory, mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb(idb);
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

const getStored = (id: string, idb: IDBFactory) => withStore<Stored | undefined>(idb, 'readonly', s => s.get(id));
const putStored = (record: Stored, idb: IDBFactory) => withStore(idb, 'readwrite', s => s.put(record));

/** The details of all scores, the most recently changed first. */
export async function listScores(idb: IDBFactory = indexedDB): Promise<Entry[]> {
  const all = await withStore<Stored[]>(idb, 'readonly', s => s.getAll());
  return all
    .map(({ score: _score, ...entry }) => entry)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/** The score, or null when it does not exist or cannot be read. */
export async function loadScore(id: string, idb: IDBFactory = indexedDB): Promise<Score | null> {
  try {
    const record = await getStored(id, idb);
    return record ? parseScore(record.score) : null;
  } catch {
    return null;
  }
}

/** Adds a score and returns its id. */
export async function addScore(score: Score, idb: IDBFactory = indexedDB, now = Date.now()): Promise<string> {
  const id = crypto.randomUUID();
  await putStored(toStored(id, score, now, null), idb);
  return id;
}

/** Writes the score over the stored one. The export time stays. */
export async function saveScore(id: string, score: Score, idb: IDBFactory = indexedDB, now = Date.now()): Promise<void> {
  const before = await getStored(id, idb);
  await putStored(toStored(id, score, now, before?.exportedAt ?? null), idb);
}

export async function renameScore(id: string, name: string, idb: IDBFactory = indexedDB, now = Date.now()): Promise<void> {
  const score = await loadScore(id, idb);
  if (score) await saveScore(id, { ...score, name }, idb, now);
}

/** Adds a copy and returns its id, or null when the score does not exist. */
export async function duplicateScore(id: string, idb: IDBFactory = indexedDB, now = Date.now()): Promise<string | null> {
  const score = await loadScore(id, idb);
  return score ? addScore({ ...score, name: `${score.name} copy` }, idb, now) : null;
}

export async function deleteScore(id: string, idb: IDBFactory = indexedDB): Promise<void> {
  await withStore(idb, 'readwrite', s => s.delete(id));
}

export async function markExported(id: string, idb: IDBFactory = indexedDB, now = Date.now()): Promise<void> {
  const record = await getStored(id, idb);
  if (record) await putStored({ ...record, exportedAt: now }, idb);
}

/** never: no exported file exists. stale: the score changed after the export. */
export function exportState(entry: Entry): 'never' | 'stale' | 'current' {
  if (entry.exportedAt === null) return 'never';
  return entry.exportedAt < entry.updatedAt ? 'stale' : 'current';
}
