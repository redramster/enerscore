import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import {
  addScore, deleteScore, duplicateScore, exportState, forgetDeleted, listDeleted, listScores, loadRecord, loadScore, clearSync, markExported, hasUnversionedChanges, markVersioned, putRemote, renameScore, saveScore, setSync, addPlaylist, applyPlaylists, deletePlaylist, listPlaylists, playlistState, savePlaylist, addPdf, loadFile, addScoreWithPdf, hasFile, putFile,
} from './library';
import { createPdfScore, createScore, serializeScore } from './model';

function sample(name = 'Prelude') {
  const score = createScore(name, 'piano', 3);
  score.pages[0].strokes.push({ width: 0.6, points: [1, 2, 3, 4] });
  return score;
}

describe('score library', () => {
  it('is empty at first', async () => {
    expect(await listScores(new IDBFactory())).toEqual([]);
  });

  it('adds a score and lists its details', async () => {
    const idb = new IDBFactory();
    const id = await addScore(sample(), idb, 1000);
    expect(await listScores(idb)).toEqual([
      { id, name: 'Prelude', arrangement: 'piano', pages: 1, updatedAt: 1000, exportedAt: null, sync: null, versionedAt: null, file: null },
    ]);
  });

  it('loads a score with its strokes', async () => {
    const idb = new IDBFactory();
    const id = await addScore(sample(), idb);
    expect(await loadScore(id, idb)).toEqual(sample());
    expect(await loadScore('missing', idb)).toBeNull();
  });

  it('lists the most recently changed score first', async () => {
    const idb = new IDBFactory();
    const a = await addScore(sample('A'), idb, 1000);
    const b = await addScore(sample('B'), idb, 2000);
    expect((await listScores(idb)).map(e => e.id)).toEqual([b, a]);
    await saveScore(a, sample('A'), idb, 3000);
    expect((await listScores(idb)).map(e => e.id)).toEqual([a, b]);
  });

  it('saves changes over the same score', async () => {
    const idb = new IDBFactory();
    const id = await addScore(sample(), idb, 1000);
    const changed = sample('Prelude in C');
    changed.pages.push({ strokes: [] });
    await saveScore(id, changed, idb, 2000);
    const list = await listScores(idb);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ name: 'Prelude in C', pages: 2, updatedAt: 2000 });
  });

  it('renames a score in the list and in the score', async () => {
    const idb = new IDBFactory();
    const id = await addScore(sample(), idb, 1000);
    await renameScore(id, 'Etude', idb, 2000);
    expect((await listScores(idb))[0].name).toBe('Etude');
    expect((await loadScore(id, idb))!.name).toBe('Etude');
  });

  it('duplicates a score as a separate copy', async () => {
    const idb = new IDBFactory();
    const id = await addScore(sample(), idb, 1000);
    await markExported(id, idb, 1500);
    const copy = await duplicateScore(id, idb, 2000);
    expect(copy).not.toBe(id);
    const list = await listScores(idb);
    expect(list.map(e => e.name)).toEqual(['Prelude copy', 'Prelude']);
    expect(list[0].exportedAt).toBeNull();
    expect((await loadScore(copy!, idb))!.pages).toEqual(sample().pages);
  });

  it('deletes one score only', async () => {
    const idb = new IDBFactory();
    const a = await addScore(sample('A'), idb);
    const b = await addScore(sample('B'), idb);
    await deleteScore(a, idb);
    expect((await listScores(idb)).map(e => e.id)).toEqual([b]);
  });

  it('skips a stored score that is broken', async () => {
    const idb = new IDBFactory();
    const id = await addScore(sample(), idb);
    await saveScore(id, { ...sample(), pages: [] }, idb);
    expect(await loadScore(id, idb)).toBeNull();
  });

  it('moves the draft of the earlier version into the library', async () => {
    const idb = new IDBFactory();
    await new Promise<void>((resolve, reject) => {
      const open = idb.open('enerscore', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('draft');
      open.onsuccess = () => {
        const tx = open.result.transaction('draft', 'readwrite');
        tx.objectStore('draft').put({ score: serializeScore(sample('Old draft')), dirty: true }, 'current');
        tx.oncomplete = () => { open.result.close(); resolve(); };
      };
      open.onerror = () => reject(open.error);
    });
    const list = await listScores(idb);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ name: 'Old draft', exportedAt: null });
    expect(await loadScore(list[0].id, idb)).toEqual(sample('Old draft'));
  });
});

describe('export state', () => {
  const entry = { id: 'x', name: 'A', arrangement: 'single' as const, pages: 1, updatedAt: 2000, exportedAt: null as number | null, sync: null, versionedAt: null, file: null };

  it('is "never" before the first export', () => {
    expect(exportState(entry)).toBe('never');
  });
  it('is "current" when nothing changed after the export', async () => {
    expect(exportState({ ...entry, exportedAt: 2000 })).toBe('current');
  });
  it('is "stale" when the score changed after the export', () => {
    expect(exportState({ ...entry, exportedAt: 1500 })).toBe('stale');
  });

  it('keeps the export time when the score is saved again', async () => {
    const idb = new IDBFactory();
    const id = await addScore(sample(), idb, 1000);
    await markExported(id, idb, 1500);
    expect(exportState((await listScores(idb))[0])).toBe('current');
    await saveScore(id, sample(), idb, 2000);
    expect((await listScores(idb))[0]).toMatchObject({ exportedAt: 1500, updatedAt: 2000 });
  });
});

describe('sync records', () => {
  const info = { fileId: 'f1', localAt: 1000, rev: 'r1' };

  it('remembers the Drive file of a score, and keeps it when the score is saved', async () => {
    const idb = new IDBFactory();
    const id = await addScore(sample(), idb, 1000);
    await setSync(id, info, idb);
    await saveScore(id, sample('Changed'), idb, 2000);
    expect((await listScores(idb))[0]).toMatchObject({ updatedAt: 2000, sync: info });
  });

  it('gives the stored text and time of a score for upload', async () => {
    const idb = new IDBFactory();
    const id = await addScore(sample(), idb, 1000);
    expect(await loadRecord(id, idb)).toEqual({ name: 'Prelude', text: serializeScore(sample()), updatedAt: 1000 });
    expect(await loadRecord('missing', idb)).toBeNull();
  });

  it('stores a score from Drive under its id', async () => {
    const idb = new IDBFactory();
    await putRemote('remote-id', serializeScore(sample('From Drive')), 5000, { ...info, localAt: 5000 }, idb);
    expect(await listScores(idb)).toEqual([
      { id: 'remote-id', name: 'From Drive', arrangement: 'piano', pages: 1, updatedAt: 5000, exportedAt: null, sync: { ...info, localAt: 5000 }, versionedAt: null, file: null },
    ]);
    await expect(putRemote('bad', '{oops', 1, info, idb)).rejects.toThrow();
  });

  it('tells whether the score changed after the last version kept in Drive', async () => {
    const idb = new IDBFactory();
    const id = await addScore(sample(), idb, 1000);
    expect(await hasUnversionedChanges(id, idb)).toBe(true);
    await markVersioned(id, 1000, idb);
    expect(await hasUnversionedChanges(id, idb)).toBe(false);
    await saveScore(id, sample('Changed'), idb, 2000);
    expect((await listScores(idb))[0].versionedAt).toBe(1000);
    expect(await hasUnversionedChanges(id, idb)).toBe(true);
    expect(await hasUnversionedChanges('missing', idb)).toBe(false);
  });

  it('a duplicate has no Drive file', async () => {
    const idb = new IDBFactory();
    const id = await addScore(sample(), idb, 1000);
    await setSync(id, info, idb);
    const copy = await duplicateScore(id, idb, 2000);
    expect((await listScores(idb)).find(e => e.id === copy)!.sync).toBeNull();
  });

  it('remembers the deletion of a synced score, so Drive can follow', async () => {
    const idb = new IDBFactory();
    const a = await addScore(sample('A'), idb);
    const b = await addScore(sample('B'), idb);
    await setSync(a, info, idb);
    await deleteScore(a, idb);
    await deleteScore(b, idb);
    expect(await listDeleted(idb)).toEqual([{ id: a, fileId: 'f1' }]);
    await forgetDeleted(a, idb);
    expect(await listDeleted(idb)).toEqual([]);
  });

  it('does not remember a deletion that came from Drive', async () => {
    const idb = new IDBFactory();
    const a = await addScore(sample('A'), idb);
    await setSync(a, info, idb);
    await deleteScore(a, idb, { remember: false });
    expect(await listDeleted(idb)).toEqual([]);
  });
});

describe('change of Google account', () => {
  it('forgets all Drive files and deletions, and keeps the scores', async () => {
    const idb = new IDBFactory();
    const info = { fileId: 'f1', localAt: 1000, rev: 'r1' };
    const a = await addScore(sample('A'), idb, 1000);
    const b = await addScore(sample('B'), idb, 1000);
    await setSync(a, info, idb);
    await setSync(b, { ...info, fileId: 'f2' }, idb);
    await markVersioned(a, 1000, idb);
    await deleteScore(b, idb);
    await clearSync(idb);
    expect(await listScores(idb)).toEqual([expect.objectContaining({ id: a, sync: null, versionedAt: null, updatedAt: 1000 })]);
    expect(await listDeleted(idb)).toEqual([]);
  });
});

describe('playlists in the library', () => {
  it('keeps playlists by name, and a score can be in more than one', async () => {
    const idb = new IDBFactory();
    const a = await addScore(sample('A'), idb);
    const b = await addScore(sample('B'), idb);
    const gig = await addPlaylist('Gig', [b, a], idb, 1);
    await addPlaylist('Ballads', [a], idb, 1);
    expect((await listPlaylists(idb)).map(p => [p.name, p.scoreIds])).toEqual([['Ballads', [a]], ['Gig', [b, a]]]);
    await savePlaylist({ ...gig, name: 'Friday gig' }, idb);
    expect((await listPlaylists(idb)).map(p => p.name)).toEqual(['Ballads', 'Friday gig']);
    await deletePlaylist(gig.id, idb);
    expect((await listPlaylists(idb)).map(p => p.name)).toEqual(['Ballads']);
    expect(await listScores(idb)).toHaveLength(2);   // deleting a playlist keeps its scores
  });

  it('takes a deleted score out of every playlist', async () => {
    const idb = new IDBFactory();
    const a = await addScore(sample('A'), idb);
    const b = await addScore(sample('B'), idb);
    await addPlaylist('Gig', [a, b], idb);
    await addPlaylist('Ballads', [a], idb);
    await deleteScore(a, idb);
    expect((await listPlaylists(idb)).map(p => p.scoreIds)).toEqual([[], [b]]);
  });
});

describe('imported PDFs', () => {
  const bytes = () => new Uint8Array([37, 80, 68, 70, 45, 49]).buffer;   // "%PDF-1"

  it('stores the PDF of a score file anew, with the strokes and staffs of the file', async () => {
    const idb = new IDBFactory();
    const score = createPdfScore('From a file', 'old-file-id', 2);
    score.pages[0].strokes.push({ width: 0.6, points: [1, 2, 3, 4] });
    score.pages[0].staves = [{ top: 30, space: 1.8, x0: 15, x1: 190 }];
    const id = await addScoreWithPdf(score, bytes(), idb, 10);
    const [entry] = await listScores(idb);
    expect(entry.file).not.toBe('old-file-id');
    expect(new Uint8Array((await loadFile(entry.file!, idb))!)).toEqual(new Uint8Array(bytes()));
    const back = (await loadScore(id, idb))!;
    expect(back.pages[0].strokes).toHaveLength(1);
    expect(back.pages[0].staves).toHaveLength(1);
  });

  it('stores the bytes of a PDF from Drive and tells whether they are here', async () => {
    const idb = new IDBFactory();
    expect(await hasFile('pdf1', idb)).toBe(false);
    await putFile('pdf1', bytes(), idb);
    expect(await hasFile('pdf1', idb)).toBe(true);
    expect(new Uint8Array((await loadFile('pdf1', idb))!)).toEqual(new Uint8Array(bytes()));
  });

  it('stores the file and a score with a page for each PDF page', async () => {
    const idb = new IDBFactory();
    const id = await addPdf('Autumn Leaves', bytes(), 3, idb, 10);
    const [entry] = await listScores(idb);
    expect(entry).toMatchObject({ id, name: 'Autumn Leaves', pages: 3 });
    expect(entry.file).toEqual(expect.any(String));
    expect(new Uint8Array((await loadFile(entry.file!, idb))!)).toEqual(new Uint8Array(bytes()));
    expect((await loadScore(id, idb))!.pdf).toEqual({ file: entry.file });
  });

  it('keeps the file while a copy still shows it, and deletes it with the last one', async () => {
    const idb = new IDBFactory();
    const id = await addPdf('Solar', bytes(), 1, idb);
    const copy = (await duplicateScore(id, idb))!;
    const file = (await listScores(idb))[0].file!;
    await deleteScore(id, idb);
    expect(await loadFile(file, idb)).not.toBeNull();
    await deleteScore(copy, idb);
    expect(await loadFile(file, idb)).toBeNull();
  });

  it('gives a score no file', async () => {
    const idb = new IDBFactory();
    await addScore(createScore('Plain'), idb);
    expect((await listScores(idb))[0].file).toBeNull();
  });
});

describe('playlists for sync', () => {
  it('keeps a mark for a deleted playlist, which the list does not show', async () => {
    const idb = new IDBFactory();
    const gig = await addPlaylist('Gig', [], idb, 1);
    await deletePlaylist(gig.id, idb, 5);
    expect(await listPlaylists(idb)).toEqual([]);
    expect(await playlistState(idb)).toEqual({ playlists: [], deleted: [{ id: gig.id, deletedAt: 5 }] });
  });

  it('stores the merged playlists, but not over a change made during the sync', async () => {
    const idb = new IDBFactory();
    const a = await addPlaylist('A', [], idb, 1);
    const b = await addPlaylist('B', [], idb, 1);
    const before = await playlistState(idb);
    // During the sync the user renames B.
    await savePlaylist({ ...b, name: 'B2', updatedAt: 3 }, idb);
    const after = { playlists: [{ ...a, name: 'A from Drive', updatedAt: 2 }, { ...b, name: 'B from Drive', updatedAt: 2 }, { id: 'c', name: 'C', scoreIds: [], updatedAt: 2 }], deleted: [] };
    expect(await applyPlaylists(before, after, idb)).toBe(true);
    expect((await listPlaylists(idb)).map(p => p.name)).toEqual(['A from Drive', 'B2', 'C']);
    // Nothing to change the second time.
    const now = await playlistState(idb);
    expect(await applyPlaylists(now, now, idb)).toBe(false);
  });
});
