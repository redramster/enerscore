import { describe, expect, it } from 'vitest';
import { plan, Syncer, type Remote, type SyncDrive, type SyncStore } from './sync';
import { parsePlaylists, playlistsText, type PlaylistState } from './playlistSync';
import type { SyncInfo } from './library';

const remote = (scoreId: string, rev = 'r1', modifiedAt = 5000): Remote => ({ fileId: `f-${scoreId}`, scoreId, rev, modifiedAt });
const synced = (id: string, rev = 'r1', localAt = 1000): SyncInfo => ({ fileId: `f-${id}`, localAt, rev });

describe('plan', () => {
  it('uploads a score that Drive does not have', () => {
    expect(plan([{ id: 'a', updatedAt: 1000, sync: null }], [], [])).toEqual([{ type: 'upload', id: 'a', fileId: null }]);
  });

  it('downloads a score that this device does not have', () => {
    expect(plan([], [remote('a')], [])).toEqual([{ type: 'download', id: 'a', remote: remote('a') }]);
  });

  it('does nothing when both sides are as they were at the last sync', () => {
    expect(plan([{ id: 'a', updatedAt: 1000, sync: synced('a') }], [remote('a')], [])).toEqual([]);
  });

  it('uploads over the Drive file when only this device changed', () => {
    expect(plan([{ id: 'a', updatedAt: 2000, sync: synced('a') }], [remote('a')], [])).toEqual([
      { type: 'upload', id: 'a', fileId: 'f-a' },
    ]);
  });

  it('downloads when only Drive changed', () => {
    expect(plan([{ id: 'a', updatedAt: 1000, sync: synced('a') }], [remote('a', 'r2')], [])).toEqual([
      { type: 'download', id: 'a', remote: remote('a', 'r2') },
    ]);
  });

  it('keeps both versions when both sides changed', () => {
    expect(plan([{ id: 'a', updatedAt: 2000, sync: synced('a') }], [remote('a', 'r2')], [])).toEqual([
      { type: 'conflict', id: 'a', remote: remote('a', 'r2') },
    ]);
  });

  it('keeps both versions when an unsynced score meets a Drive file with the same id', () => {
    expect(plan([{ id: 'a', updatedAt: 2000, sync: null }], [remote('a')], [])[0].type).toBe('conflict');
  });

  it('deletes here a score that another device deleted', () => {
    expect(plan([{ id: 'a', updatedAt: 1000, sync: synced('a') }], [], [])).toEqual([{ type: 'deleteLocal', id: 'a' }]);
  });

  it('uploads again a score that another device deleted and this device changed', () => {
    expect(plan([{ id: 'a', updatedAt: 2000, sync: synced('a') }], [], [])).toEqual([{ type: 'upload', id: 'a', fileId: null }]);
  });

  it('deletes from Drive a score that this device deleted', () => {
    expect(plan([], [remote('a')], [{ id: 'a', fileId: 'f-a' }])).toEqual([{ type: 'deleteRemote', id: 'a', fileId: 'f-a' }]);
  });

  it('forgets a deletion when the Drive file is gone', () => {
    expect(plan([], [], [{ id: 'a', fileId: 'f-a' }])).toEqual([{ type: 'forget', id: 'a' }]);
  });

  it('uses one Drive file when Drive has two for the same score', () => {
    const actions = plan([], [remote('a'), { ...remote('a'), fileId: 'f-dup' }], []);
    expect(actions).toEqual([{ type: 'download', id: 'a', remote: remote('a') }]);
  });
});

/** A Drive and a library in memory. */
function world() {
  const files = new Map<string, { scoreId: string; name: string; text: string; rev: string; modifiedAt: number }>();
  const records = new Map<string, { name: string; text: string; updatedAt: number; sync: SyncInfo | null }>();
  const deleted = new Map<string, string>();
  /** PDFs that the scores here use: file id -> its score's name and its bytes, or null when not on this device. */
  const localPdfs = new Map<string, { name: string; data: ArrayBuffer | null }>();
  const drivePdfs = new Map<string, { file: string; name: string; data: ArrayBuffer; createdAt: number }>();
  const playlistFiles = new Map<string, string>();
  let playlists: PlaylistState = { playlists: [], deleted: [] };
  let counter = 0;
  let now = 10 * 3600_000;
  let busy: string | null = null;
  const drive: SyncDrive = {
    list: async () => [...files].map(([fileId, f]) => ({ fileId, scoreId: f.scoreId, rev: f.rev, modifiedAt: f.modifiedAt })),
    download: async fileId => playlistFiles.get(fileId) ?? files.get(fileId)!.text,
    create: async (scoreId, name, text) => {
      const fileId = `f${++counter}`;
      files.set(fileId, { scoreId, name, text, rev: `rev${counter}`, modifiedAt: 9000 });
      return { fileId, rev: `rev${counter}` };
    },
    update: async (fileId, name, text) => {
      const file = files.get(fileId);
      if (!file) throw new Error('Google Drive error 404');
      Object.assign(file, { name, text, rev: `rev${++counter}` });
      return { fileId, rev: file.rev };
    },
    trash: async fileId => void (files.delete(fileId) || drivePdfs.delete(fileId)),
    listPdfs: async () => [...drivePdfs].map(([driveId, p]) => ({ driveId, file: p.file, createdAt: p.createdAt })),
    uploadPdf: async (file, name, data) => void drivePdfs.set(`p${++counter}`, { file, name, data, createdAt: now }),
    downloadPdf: async driveId => drivePdfs.get(driveId)!.data,
    listPlaylistFiles: async () => [...playlistFiles.keys()],
    savePlaylists: async (fileId, text) => {
      const id = fileId ?? `pl${++counter}`;
      playlistFiles.set(id, text);
      return id;
    },
  };
  const store: SyncStore = {
    list: async () => [...records].map(([id, r]) => ({ id, updatedAt: r.updatedAt, sync: r.sync })),
    listDeleted: async () => [...deleted].map(([id, fileId]) => ({ id, fileId })),
    loadRecord: async id => records.get(id) ?? null,
    setSync: async (id, sync) => void (records.get(id)!.sync = sync),
    putRemote: async (id, text, updatedAt, sync) => void records.set(id, { name: JSON.parse(text).name, text, updatedAt, sync }),
    addCopy: async (name, text) => void records.set(`copy${++counter}`, { name, text, updatedAt: 7000, sync: null }),
    removeLocal: async id => void records.delete(id),
    forgetDeleted: async id => void deleted.delete(id),
    pdfs: async () => [...localPdfs].map(([file, p]) => ({ file, name: p.name, present: p.data !== null })),
    loadPdf: async file => localPdfs.get(file)?.data ?? null,
    putPdf: async (file, data) => void (localPdfs.get(file)!.data = data),
    playlistState: async () => playlists,
    applyPlaylists: async (_before, after) => {
      const changed = JSON.stringify(after) !== JSON.stringify(playlists);
      playlists = after;
      return changed;
    },
  };
  const text = (name: string) => JSON.stringify({ name });
  return {
    files, records, deleted, localPdfs, drivePdfs, drive, store, text, playlistFiles,
    playlists: () => playlists,
    setPlaylists: (s: PlaylistState) => (playlists = s),
    syncer: new Syncer(store, drive, () => busy, () => false, () => now),
    setBusy: (id: string | null) => (busy = id),
    later: (ms: number) => (now += ms),
  };
}

describe('Syncer', () => {
  it('uploads a new score and remembers the Drive file', async () => {
    const w = world();
    w.records.set('a', { name: 'A', text: w.text('A'), updatedAt: 1000, sync: null });
    const result = await w.syncer.run();
    expect(result).toMatchObject({ uploaded: 1, errors: [] });
    expect([...w.files.values()][0]).toMatchObject({ scoreId: 'a', name: 'A.score.json', text: w.text('A') });
    expect(w.records.get('a')!.sync).toEqual({ fileId: 'f1', localAt: 1000, rev: 'rev1' });
    expect((await w.syncer.run()).uploaded).toBe(0);
  });

  it('downloads a score from another device', async () => {
    const w = world();
    w.files.set('fx', { scoreId: 'b', name: 'B', text: w.text('B'), rev: 'r1', modifiedAt: 5000 });
    expect(await w.syncer.run()).toMatchObject({ downloaded: 1 });
    expect(w.records.get('b')).toEqual({ name: 'B', text: w.text('B'), updatedAt: 5000, sync: { fileId: 'fx', localAt: 5000, rev: 'r1' } });
    expect(await w.syncer.run()).toMatchObject({ downloaded: 0, uploaded: 0 });
  });

  it('uploads a change over the same Drive file', async () => {
    const w = world();
    w.records.set('a', { name: 'A', text: w.text('A'), updatedAt: 1000, sync: null });
    await w.syncer.run();
    Object.assign(w.records.get('a')!, { text: w.text('A2'), name: 'A2', updatedAt: 2000 });
    await w.syncer.run();
    expect(w.files.size).toBe(1);
    expect(w.files.get('f1')).toMatchObject({ text: w.text('A2'), name: 'A2.score.json' });
  });

  it('keeps a copy of the local version when both sides changed', async () => {
    const w = world();
    w.records.set('a', { name: 'A', text: w.text('mine'), updatedAt: 2000, sync: { fileId: 'fx', localAt: 1000, rev: 'r1' } });
    w.files.set('fx', { scoreId: 'a', name: 'A', text: w.text('theirs'), rev: 'r2', modifiedAt: 5000 });
    expect(await w.syncer.run()).toMatchObject({ conflicts: 1 });
    expect(w.records.get('a')!.text).toBe(w.text('theirs'));
    const copy = [...w.records.values()].find(r => r.sync === null)!;
    expect(copy).toMatchObject({ name: 'A (conflict copy)', text: w.text('mine') });
  });

  it('makes no copy when Drive already has the text of this device', async () => {
    // The page closed after Drive took the upload and before the app stored the result.
    const w = world();
    w.records.set('a', { name: 'A', text: w.text('mine'), updatedAt: 2000, sync: { fileId: 'fx', localAt: 1000, rev: 'r1' } });
    w.files.set('fx', { scoreId: 'a', name: 'A', text: w.text('mine'), rev: 'r2', modifiedAt: 5000 });
    expect(await w.syncer.run()).toMatchObject({ conflicts: 0, downloaded: 0, uploaded: 0, errors: [] });
    expect(w.records.size).toBe(1);
    expect(w.records.get('a')).toMatchObject({ updatedAt: 2000, sync: { fileId: 'fx', localAt: 2000, rev: 'r2' } });
    expect(await w.syncer.run()).toMatchObject({ conflicts: 0, uploaded: 0 });
  });

  it('settles such a conflict on the open score too, and leaves a real one waiting', async () => {
    const w = world();
    w.records.set('a', { name: 'A', text: w.text('mine'), updatedAt: 2000, sync: { fileId: 'fx', localAt: 1000, rev: 'r1' } });
    w.files.set('fx', { scoreId: 'a', name: 'A', text: w.text('mine'), rev: 'r2', modifiedAt: 5000 });
    w.setBusy('a');
    expect(await w.syncer.run()).toMatchObject({ waiting: 0, conflicts: 0 });
    expect(w.records.get('a')!.sync).toEqual({ fileId: 'fx', localAt: 2000, rev: 'r2' });
    Object.assign(w.records.get('a')!, { text: w.text('mine2'), updatedAt: 3000 });
    Object.assign(w.files.get('fx')!, { text: w.text('theirs'), rev: 'r3' });
    expect(await w.syncer.run()).toMatchObject({ waiting: 1, conflicts: 0 });
    expect(w.records.get('a')!.text).toBe(w.text('mine2'));
    expect(w.records.size).toBe(1);
  });

  it('deletes the Drive file of a score that was deleted here', async () => {
    const w = world();
    w.files.set('fx', { scoreId: 'a', name: 'A', text: w.text('A'), rev: 'r1', modifiedAt: 5000 });
    w.deleted.set('a', 'fx');
    expect(await w.syncer.run()).toMatchObject({ deleted: 1, downloaded: 0 });
    expect(w.files.size).toBe(0);
    expect(w.deleted.size).toBe(0);
  });

  it('deletes here a score that was deleted on another device', async () => {
    const w = world();
    w.records.set('a', { name: 'A', text: w.text('A'), updatedAt: 1000, sync: { fileId: 'gone', localAt: 1000, rev: 'r1' } });
    expect(await w.syncer.run()).toMatchObject({ deleted: 1 });
    expect(w.records.size).toBe(0);
  });

  it('does not replace or delete the score that is open, and does it on the next run', async () => {
    const w = world();
    w.records.set('a', { name: 'A', text: w.text('A'), updatedAt: 1000, sync: { fileId: 'fx', localAt: 1000, rev: 'r1' } });
    w.files.set('fx', { scoreId: 'a', name: 'A', text: w.text('theirs'), rev: 'r2', modifiedAt: 5000 });
    w.setBusy('a');
    expect(await w.syncer.run()).toMatchObject({ downloaded: 0, waiting: 1 });
    expect(w.records.get('a')!.text).toBe(w.text('A'));
    w.setBusy(null);
    expect(await w.syncer.run()).toMatchObject({ downloaded: 1, waiting: 0 });
  });

  it('uploads the open score', async () => {
    const w = world();
    w.records.set('a', { name: 'A', text: w.text('A'), updatedAt: 1000, sync: null });
    w.setBusy('a');
    expect(await w.syncer.run()).toMatchObject({ uploaded: 1 });
  });

  it('goes on with the other scores when one fails, and reports it', async () => {
    const w = world();
    w.records.set('a', { name: 'A', text: w.text('A2'), updatedAt: 2000, sync: { fileId: 'fx', localAt: 1000, rev: 'r1' } });
    w.files.set('fx', { scoreId: 'a', name: 'A', text: w.text('A'), rev: 'r1', modifiedAt: 5000 });
    w.records.set('b', { name: 'B', text: w.text('B'), updatedAt: 1000, sync: null });
    w.drive.update = async () => { throw new Error('Google Drive error 500'); };
    const result = await w.syncer.run();
    expect(result.uploaded).toBe(1);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain('500');
  });

  it('runs one sync at a time', async () => {
    const w = world();
    w.records.set('a', { name: 'A', text: w.text('A'), updatedAt: 1000, sync: null });
    const [first, second] = await Promise.all([w.syncer.run(), w.syncer.run()]);
    expect(first).toBe(second);
    expect(w.files.size).toBe(1);
  });
});

describe('Syncer and PDFs', () => {
  const bytes = (n: number) => new Uint8Array([37, 80, 68, 70, n]).buffer;

  it('uploads a PDF once, under the id of the PDF, even when two scores use it', async () => {
    const w = world();
    w.localPdfs.set('pdf1', { name: 'Song', data: bytes(1) });
    expect((await w.syncer.run()).uploaded).toBe(1);
    expect([...w.drivePdfs.values()]).toEqual([{ file: 'pdf1', name: 'Song.pdf', data: bytes(1), createdAt: expect.any(Number) }]);
    expect((await w.syncer.run()).uploaded).toBe(0);
  });

  it('downloads the PDF of a score that came from another device', async () => {
    const w = world();
    w.drivePdfs.set('d1', { file: 'pdf1', name: 'Song.pdf', data: bytes(2), createdAt: 0 });
    w.localPdfs.set('pdf1', { name: 'Song', data: null });
    expect((await w.syncer.run()).downloaded).toBe(1);
    expect(w.localPdfs.get('pdf1')!.data).toEqual(bytes(2));
    expect((await w.syncer.run()).downloaded).toBe(0);
  });

  it('trashes a PDF that no score uses, but only after an hour', async () => {
    const w = world();
    w.localPdfs.set('kept', { name: 'Kept', data: bytes(1) });
    await w.syncer.run();
    w.drivePdfs.set('dOld', { file: 'gone', name: 'Gone.pdf', data: bytes(3), createdAt: 0 });
    w.drivePdfs.set('dNew', { file: 'new', name: 'New.pdf', data: bytes(4), createdAt: 10 * 3600_000 - 60_000 });
    await w.syncer.run();
    expect([...w.drivePdfs.values()].map(p => p.file).sort()).toEqual(['kept', 'new']);
    w.later(3600_000);
    await w.syncer.run();
    expect([...w.drivePdfs.values()].map(p => p.file)).toEqual(['kept']);
  });

  it('trashes nothing after a run with an error or a score that waits', async () => {
    const w = world();
    w.drivePdfs.set('dOld', { file: 'gone', name: 'Gone.pdf', data: bytes(3), createdAt: 0 });
    w.files.set('fx', { scoreId: 'open', name: 'O', text: w.text('O'), rev: 'r1', modifiedAt: 5000 });
    w.setBusy('open');
    expect((await w.syncer.run()).waiting).toBe(1);
    expect(w.drivePdfs.size).toBe(1);
  });
});

describe('Syncer and playlists', () => {
  const gig = (updatedAt: number, scoreIds = ['a']) => ({ id: 'gig', name: 'Gig', scoreIds, updatedAt });

  it('makes no playlists file while there are no playlists', async () => {
    const w = world();
    await w.syncer.run();
    expect(w.playlistFiles.size).toBe(0);
  });

  it('puts the playlists here into Drive, and takes newer ones from Drive', async () => {
    const w = world();
    w.setPlaylists({ playlists: [gig(1000)], deleted: [] });
    await w.syncer.run();
    expect(w.playlistFiles.size).toBe(1);
    const [fileId, text] = [...w.playlistFiles][0];
    expect(parsePlaylists(text).playlists).toEqual([gig(1000)]);
    // Another device reorders the playlist.
    w.playlistFiles.set(fileId, playlistsText({ playlists: [gig(2000, ['b', 'a'])], deleted: [] }));
    await w.syncer.run();
    expect(w.playlists().playlists).toEqual([gig(2000, ['b', 'a'])]);
  });

  it('deletes here a playlist that was deleted on another device', async () => {
    const w = world();
    w.setPlaylists({ playlists: [gig(1000)], deleted: [] });
    w.playlistFiles.set('pl', playlistsText({ playlists: [], deleted: [{ id: 'gig', deletedAt: 1500 }] }));
    await w.syncer.run();
    expect(w.playlists().playlists).toEqual([]);
    expect(parsePlaylists(w.playlistFiles.get('pl')!).deleted).toEqual([{ id: 'gig', deletedAt: 1500 }]);
  });

  it('merges two playlists files into the first and trashes the second', async () => {
    const w = world();
    w.playlistFiles.set('pl1', playlistsText({ playlists: [gig(1000)], deleted: [] }));
    w.playlistFiles.set('pl2', playlistsText({ playlists: [{ id: 'jazz', name: 'Jazz', scoreIds: [], updatedAt: 1000 }], deleted: [] }));
    w.drive.trash = async fileId => void w.playlistFiles.delete(fileId);
    await w.syncer.run();
    expect([...w.playlistFiles.keys()]).toEqual(['pl1']);
    expect(parsePlaylists(w.playlistFiles.get('pl1')!).playlists.map(p => p.id)).toEqual(['gig', 'jazz']);
    expect(w.playlists().playlists.map(p => p.id)).toEqual(['gig', 'jazz']);
  });
});
