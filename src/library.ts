import { createPdfScore, parseScore, serializeScore, type Arrangement, type Score } from './model';
import type { GonePlaylist, PlaylistState } from './playlistSync';
import { withScore, type Playlist } from './playlists';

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
  /** The Drive file of the score, or null when the score was never synced. */
  sync: SyncInfo | null;
  /** The updatedAt of the score when Drive was last told to keep it as a version, or null. */
  versionedAt: number | null;
  /** For an imported PDF, the id of the PDF in the file store; null for a score. */
  file: string | null;
};
/** The state of both sides at the last sync. A difference from it shows which side changed. */
export type SyncInfo = {
  fileId: string;
  /** The updatedAt of the score at the last sync. */
  localAt: number;
  /** The content mark of the Drive file at the last sync. */
  rev: string;
};
/** A synced score that the user deleted here. The next sync deletes its Drive file. */
export type Deleted = { id: string; fileId: string };
type Stored = Entry & { score: string };

const DB_NAME = 'enerscore';
const STORE = 'scores';
const DELETED = 'deleted';
const PLAYLISTS = 'playlists';
/** The imported PDF files, as { id, data: ArrayBuffer }. */
const FILES = 'files';
/** Version 1 of the database had one unsaved score in this store. */
const OLD_STORE = 'draft';

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function toStored(id: string, score: Score, updatedAt: number, exportedAt: number | null, sync: SyncInfo | null, versionedAt: number | null = null): Stored {
  return {
    id,
    name: score.name,
    arrangement: score.arrangement,
    pages: score.pages.length,
    updatedAt,
    exportedAt,
    sync,
    versionedAt,
    file: score.pdf?.file ?? null,
    score: serializeScore(score),
  };
}

function openDb(idb: IDBFactory): Promise<IDBDatabase> {
  const open = idb.open(DB_NAME, 5);
  open.onupgradeneeded = event => {
    const db = open.result;
    if (event.oldVersion < 3) db.createObjectStore(DELETED, { keyPath: 'id' });
    if (event.oldVersion < 4) db.createObjectStore(PLAYLISTS, { keyPath: 'id' });
    if (event.oldVersion < 5) db.createObjectStore(FILES, { keyPath: 'id' });
    if (event.oldVersion >= 2) return;
    const scores = db.createObjectStore(STORE, { keyPath: 'id' });
    if (!db.objectStoreNames.contains(OLD_STORE)) return;
    const old = open.transaction!.objectStore(OLD_STORE).get('current');
    old.onsuccess = () => {
      try {
        scores.put(toStored(crypto.randomUUID(), parseScore(old.result.score), Date.now(), null, null));
      } catch {
        // There was no draft, or it was broken.
      }
      db.deleteObjectStore(OLD_STORE);
    };
  };
  return request(open);
}

async function withStore<T>(
  idb: IDBFactory,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
  name = STORE,
): Promise<T> {
  const db = await openDb(idb);
  try {
    const tx = db.transaction(name, mode);
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
    const result = await request(run(tx.objectStore(name)));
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
    .map(({ score: _score, ...entry }) => ({ ...entry, sync: entry.sync ?? null, versionedAt: entry.versionedAt ?? null, file: entry.file ?? null }))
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
  await putStored(toStored(id, score, now, null, null), idb);
  return id;
}

/** Writes the score over the stored one. The export time, the Drive file and the last version stay. */
export async function saveScore(id: string, score: Score, idb: IDBFactory = indexedDB, now = Date.now()): Promise<void> {
  const before = await getStored(id, idb);
  await putStored(toStored(id, score, now, before?.exportedAt ?? null, before?.sync ?? null, before?.versionedAt ?? null), idb);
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

/** remember: the user deleted the score here, so the next sync deletes its Drive file too. */
export async function deleteScore(id: string, idb: IDBFactory = indexedDB, { remember = true } = {}): Promise<void> {
  const record = await getStored(id, idb);
  await withStore(idb, 'readwrite', s => s.delete(id));
  // A duplicate shares the PDF file, so the file goes only with the last score that shows it.
  const file = record?.file;
  if (file && !(await listScores(idb)).some(e => e.file === file)) await withStore(idb, 'readwrite', s => s.delete(file), FILES);
  for (const list of await listPlaylists(idb)) {
    if (list.scoreIds.includes(id)) await savePlaylist(withScore(list, id, false), idb);
  }
  if (remember && record?.sync) await withStore(idb, 'readwrite', s => s.put({ id, fileId: record.sync!.fileId } satisfies Deleted), DELETED);
}

export function listDeleted(idb: IDBFactory = indexedDB): Promise<Deleted[]> {
  return withStore<Deleted[]>(idb, 'readonly', s => s.getAll(), DELETED);
}

export async function forgetDeleted(id: string, idb: IDBFactory = indexedDB): Promise<void> {
  await withStore(idb, 'readwrite', s => s.delete(id), DELETED);
}

/** The stored text of a score and the time of its last change, for upload. */
export async function loadRecord(id: string, idb: IDBFactory = indexedDB): Promise<{ name: string; text: string; updatedAt: number } | null> {
  const record = await getStored(id, idb);
  return record ? { name: record.name, text: record.score, updatedAt: record.updatedAt } : null;
}

export async function setSync(id: string, sync: SyncInfo, idb: IDBFactory = indexedDB): Promise<void> {
  const record = await getStored(id, idb);
  if (record) await putStored({ ...record, sync }, idb);
}

/** Stores a score that came from Drive. Throws when the text is not a score. */
export async function putRemote(id: string, text: string, updatedAt: number, sync: SyncInfo, idb: IDBFactory = indexedDB): Promise<void> {
  await putStored(toStored(id, parseScore(text), updatedAt, null, sync), idb);
}

export async function markExported(id: string, idb: IDBFactory = indexedDB, now = Date.now()): Promise<void> {
  const record = await getStored(id, idb);
  if (record) await putStored({ ...record, exportedAt: now }, idb);
}

/** Remembers that Drive keeps the score as it was at updatedAt. */
export async function markVersioned(id: string, updatedAt: number, idb: IDBFactory = indexedDB): Promise<void> {
  const record = await getStored(id, idb);
  if (record) await putStored({ ...record, versionedAt: updatedAt }, idb);
}

/** True when the score changed after the last version that Drive keeps, or has no such version. */
export async function hasUnversionedChanges(id: string, idb: IDBFactory = indexedDB): Promise<boolean> {
  const record = await getStored(id, idb);
  return !!record && (record.versionedAt ?? null) !== record.updatedAt;
}

/** never: no exported file exists. stale: the score changed after the export. */
export function exportState(entry: Entry): 'never' | 'stale' | 'current' {
  if (entry.exportedAt === null) return 'never';
  return entry.exportedAt < entry.updatedAt ? 'stale' : 'current';
}

/**
 * Forgets which Drive file belongs to which score. The Drive files belong to one
 * Google account. With another account they do not exist, and a sync would read
 * that as "deleted on another device" and delete the scores here.
 */
export async function clearSync(idb: IDBFactory = indexedDB): Promise<void> {
  const all = await withStore<Stored[]>(idb, 'readonly', s => s.getAll());
  // A kept version is in the Drive of the other account too.
  for (const record of all) {
    if (record.sync || record.versionedAt) await putStored({ ...record, sync: null, versionedAt: null }, idb);
  }
  await withStore(idb, 'readwrite', s => s.clear(), DELETED);
}

/** Stores an imported PDF and adds its score, with no ink yet. Returns the id of the score. */
export async function addPdf(name: string, data: ArrayBuffer, pageCount: number, idb: IDBFactory = indexedDB, now = Date.now()): Promise<string> {
  const file = crypto.randomUUID();
  await withStore(idb, 'readwrite', s => s.put({ id: file, data }), FILES);
  return addScore(createPdfScore(name, file, pageCount), idb, now);
}

/** Adds a score made from a PDF, with its PDF, as from a score file: the PDF is stored anew. */
export async function addScoreWithPdf(score: Score, data: ArrayBuffer, idb: IDBFactory = indexedDB, now = Date.now()): Promise<string> {
  const file = crypto.randomUUID();
  await withStore(idb, 'readwrite', s => s.put({ id: file, data }), FILES);
  return addScore({ ...score, pdf: { ...score.pdf, file } }, idb, now);
}

/** Stores the bytes of a PDF under its id, as they came from Drive. */
export async function putFile(file: string, data: ArrayBuffer, idb: IDBFactory = indexedDB): Promise<void> {
  await withStore(idb, 'readwrite', s => s.put({ id: file, data }), FILES);
}

/** Whether the bytes of a PDF are on this device, without reading them. */
export async function hasFile(file: string, idb: IDBFactory = indexedDB): Promise<boolean> {
  return (await withStore<number>(idb, 'readonly', s => s.count(file), FILES)) > 0;
}

/** The bytes of a stored PDF, or null when it is gone. */
export async function loadFile(file: string, idb: IDBFactory = indexedDB): Promise<ArrayBuffer | null> {
  const record = await withStore<{ id: string; data: ArrayBuffer } | undefined>(idb, 'readonly', s => s.get(file), FILES);
  return record?.data ?? null;
}

/** A record of the playlists store: a playlist, or the mark that a deleted one leaves for sync. */
type PlaylistRecord = Playlist | GonePlaylist;
const isGone = (r: PlaylistRecord): r is GonePlaylist => 'deletedAt' in r;

/** The playlists, by name. */
export async function listPlaylists(idb: IDBFactory = indexedDB): Promise<Playlist[]> {
  const all = await withStore<PlaylistRecord[]>(idb, 'readonly', s => s.getAll(), PLAYLISTS);
  return all.filter((r): r is Playlist => !isGone(r)).sort((a, b) => a.name.localeCompare(b.name));
}

/** The playlists and the deletion marks, for sync. */
export async function playlistState(idb: IDBFactory = indexedDB): Promise<PlaylistState> {
  const all = await withStore<PlaylistRecord[]>(idb, 'readonly', s => s.getAll(), PLAYLISTS);
  return { playlists: all.filter((r): r is Playlist => !isGone(r)), deleted: all.filter(isGone) };
}

const sameRecord = (a: PlaylistRecord | undefined, b: PlaylistRecord | undefined) =>
  a === b || (!!a && !!b && (isGone(a) ? isGone(b) && a.deletedAt === b.deletedAt : !isGone(b) && a.updatedAt === b.updatedAt));

/**
 * Stores the merged playlists from sync. `before` is the state the merge started from. A
 * playlist that the user changed since then is left as it is; the next sync merges it.
 */
export async function applyPlaylists(before: PlaylistState, after: PlaylistState, idb: IDBFactory = indexedDB): Promise<boolean> {
  const was = new Map<string, PlaylistRecord>([...before.playlists, ...before.deleted].map(r => [r.id, r]));
  const now = new Map<string, PlaylistRecord>([...after.playlists, ...after.deleted].map(r => [r.id, r]));
  let changed = false;
  for (const id of new Set([...was.keys(), ...now.keys()])) {
    const from = was.get(id);
    const to = now.get(id);
    if (sameRecord(from, to)) continue;
    const stored = await withStore<PlaylistRecord | undefined>(idb, 'readonly', s => s.get(id), PLAYLISTS);
    if (!sameRecord(stored, from)) continue;   // changed here during the sync
    if (to) await withStore(idb, 'readwrite', s => s.put(to), PLAYLISTS);
    else await withStore(idb, 'readwrite', s => s.delete(id), PLAYLISTS);
    changed = true;
  }
  return changed;
}

/** Adds a playlist and returns it. */
export async function addPlaylist(name: string, scoreIds: string[] = [], idb: IDBFactory = indexedDB, now = Date.now()): Promise<Playlist> {
  const list: Playlist = { id: crypto.randomUUID(), name, scoreIds, updatedAt: now };
  await savePlaylist(list, idb);
  return list;
}

export async function savePlaylist(list: Playlist, idb: IDBFactory = indexedDB): Promise<void> {
  await withStore(idb, 'readwrite', s => s.put(list), PLAYLISTS);
}

/** Deletes the playlist. Its scores stay in the list of scores. A mark stays, so sync deletes it on the other devices too. */
export async function deletePlaylist(id: string, idb: IDBFactory = indexedDB, now = Date.now()): Promise<void> {
  await withStore(idb, 'readwrite', s => s.put({ id, deletedAt: now } satisfies GonePlaylist), PLAYLISTS);
}
