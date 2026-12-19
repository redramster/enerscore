import type { Deleted, SyncInfo } from './library';
import { mergePlaylists, parsePlaylists, playlistsText, type PlaylistState } from './playlistSync';

/** A score file in Drive. rev changes when the content changes. */
export type Remote = { fileId: string; scoreId: string; rev: string; modifiedAt: number };
export type LocalState = { id: string; updatedAt: number; sync: SyncInfo | null };

export type Action =
  | { type: 'upload'; id: string; fileId: string | null }
  | { type: 'download'; id: string; remote: Remote }
  | { type: 'conflict'; id: string; remote: Remote }
  | { type: 'deleteLocal'; id: string }
  | { type: 'deleteRemote'; id: string; fileId: string }
  | { type: 'forget'; id: string };

/**
 * Compares this device with Drive and lists what to do. Each score remembers both
 * sides as they were at the last sync, so the plan can tell which side changed.
 */
export function plan(locals: LocalState[], remotes: Remote[], deleted: Deleted[]): Action[] {
  const byScore = new Map<string, Remote>();
  for (const r of remotes) if (!byScore.has(r.scoreId)) byScore.set(r.scoreId, r);
  const actions: Action[] = [];

  for (const local of locals) {
    const remote = byScore.get(local.id);
    byScore.delete(local.id);
    const localChanged = !local.sync || local.updatedAt > local.sync.localAt;
    if (!remote) {
      // A synced score with no Drive file was deleted on another device.
      if (localChanged) actions.push({ type: 'upload', id: local.id, fileId: null });
      else actions.push({ type: 'deleteLocal', id: local.id });
      continue;
    }
    const remoteChanged = !local.sync || remote.rev !== local.sync.rev;
    if (localChanged && remoteChanged) actions.push({ type: 'conflict', id: local.id, remote });
    else if (localChanged) actions.push({ type: 'upload', id: local.id, fileId: remote.fileId });
    else if (remoteChanged) actions.push({ type: 'download', id: local.id, remote });
  }

  const gone = new Map(deleted.map(d => [d.id, d]));
  for (const remote of byScore.values()) {
    if (gone.has(remote.scoreId)) actions.push({ type: 'deleteRemote', id: remote.scoreId, fileId: remote.fileId });
    else actions.push({ type: 'download', id: remote.scoreId, remote });
    gone.delete(remote.scoreId);
  }
  for (const d of gone.values()) actions.push({ type: 'forget', id: d.id });
  return actions;
}

/** A PDF in Drive: its Drive file, the id of the PDF in the app (the same on every device), and when it went up. */
export type RemotePdf = { driveId: string; file: string; createdAt: number };
/** A PDF that a score on this device uses, and whether its bytes are on this device. */
export type LocalPdf = { file: string; name: string; present: boolean };

export type SyncDrive = {
  list(): Promise<Remote[]>;
  listPdfs(): Promise<RemotePdf[]>;
  uploadPdf(file: string, name: string, data: ArrayBuffer): Promise<void>;
  downloadPdf(driveId: string): Promise<ArrayBuffer>;
  download(fileId: string): Promise<string>;
  create(scoreId: string, name: string, text: string): Promise<{ fileId: string; rev: string }>;
  update(fileId: string, name: string, text: string): Promise<{ fileId: string; rev: string }>;
  trash(fileId: string): Promise<void>;
  listPlaylistFiles(): Promise<string[]>;
  savePlaylists(fileId: string | null, text: string): Promise<string>;
};

export type SyncStore = {
  list(): Promise<LocalState[]>;
  listDeleted(): Promise<Deleted[]>;
  loadRecord(id: string): Promise<{ name: string; text: string; updatedAt: number } | null>;
  setSync(id: string, sync: SyncInfo): Promise<void>;
  putRemote(id: string, text: string, updatedAt: number, sync: SyncInfo): Promise<void>;
  /** Adds a separate score with this text. */
  addCopy(name: string, text: string): Promise<void>;
  removeLocal(id: string): Promise<void>;
  forgetDeleted(id: string): Promise<void>;
  pdfs(): Promise<LocalPdf[]>;
  loadPdf(file: string): Promise<ArrayBuffer | null>;
  putPdf(file: string, data: ArrayBuffer): Promise<void>;
  playlistState(): Promise<PlaylistState>;
  /** Stores the merged playlists; true when something here changed. */
  applyPlaylists(before: PlaylistState, after: PlaylistState): Promise<boolean>;
};

/**
 * A PDF in Drive that no score here uses is trashed only after this long: it may belong
 * to a score that another device is uploading at the same time.
 */
const PDF_GRACE_MS = 60 * 60 * 1000;

export type SyncResult = {
  uploaded: number;
  downloaded: number;
  deleted: number;
  conflicts: number;
  /** Changes from Drive that wait because the score is open. */
  waiting: number;
  errors: string[];
};

/** An error that stops the whole sync, such as the end of the access to Drive. */
export type Fatal = (err: unknown) => boolean;

export class Syncer {
  private running: Promise<SyncResult> | null = null;

  constructor(
    private readonly store: SyncStore,
    private readonly drive: SyncDrive,
    /** The id of the score in the editor. Sync must not replace or delete it under the user. */
    private readonly openId: () => string | null,
    private readonly fatal: Fatal = () => false,
    private readonly now: () => number = () => Date.now(),
  ) {}

  /** Runs one sync. A call during a run gets the result of that run. */
  run(): Promise<SyncResult> {
    this.running ??= this.sync().finally(() => (this.running = null));
    return this.running;
  }

  private async sync(): Promise<SyncResult> {
    const result: SyncResult = { uploaded: 0, downloaded: 0, deleted: 0, conflicts: 0, waiting: 0, errors: [] };
    const [locals, deleted, remotes] = await Promise.all([this.store.list(), this.store.listDeleted(), this.drive.list()]);
    for (const action of plan(locals, remotes, deleted)) {
      const changesLocal = action.type === 'download' || action.type === 'conflict' || action.type === 'deleteLocal';
      const open = changesLocal && action.id === this.openId();
      try {
        if (open) {
          // A conflict with the device's own text changes nothing here, so it may settle under the user.
          if (!(action.type === 'conflict' && (await this.sameText(action.id, action.remote)))) result.waiting++;
          continue;
        }
        await this.apply(action, result);
      } catch (err) {
        if (this.fatal(err)) throw err;
        result.errors.push(err instanceof Error ? err.message : String(err));
      }
    }
    await this.syncPdfs(result);
    await this.syncPlaylists(result);
    return result;
  }

  /**
   * All playlists travel in one Drive file. Each run merges it with the playlists here (see
   * mergePlaylists), stores the result on both sides, and trashes a second file that two
   * devices made at the same time.
   */
  private async syncPlaylists(result: SyncResult): Promise<void> {
    try {
      const files = await this.drive.listPlaylistFiles();
      let there: PlaylistState = { playlists: [], deleted: [] };
      let firstText: string | null = null;
      for (const fileId of files) {
        const text = await this.drive.download(fileId);
        firstText ??= text;
        there = mergePlaylists(there, parsePlaylists(text), this.now());
      }
      const here = await this.store.playlistState();
      const merged = mergePlaylists(here, there, this.now());
      await this.store.applyPlaylists(here, merged);
      const text = playlistsText(merged);
      const empty = !merged.playlists.length && !merged.deleted.length;
      if (text !== firstText && !(empty && !files.length)) await this.drive.savePlaylists(files[0] ?? null, text);
      for (const extra of files.slice(1)) await this.drive.trash(extra);
    } catch (err) {
      if (this.fatal(err)) throw err;
      result.errors.push(err instanceof Error ? err.message : String(err));
    }
  }

  /**
   * The PDFs of the scores travel as their own Drive files. A PDF never changes, so it
   * goes up once and comes down once. It goes after the scores, so a score that just
   * arrived gets its PDF in the same run.
   */
  private async syncPdfs(result: SyncResult): Promise<void> {
    const [used, inDrive] = await Promise.all([this.store.pdfs(), this.drive.listPdfs()]);
    const byFile = new Map(inDrive.map(p => [p.file, p]));
    const seen = new Set<string>();
    for (const pdf of used) {
      if (seen.has(pdf.file)) continue;   // duplicates share their PDF
      seen.add(pdf.file);
      const remote = byFile.get(pdf.file);
      try {
        if (pdf.present && !remote) {
          const data = await this.store.loadPdf(pdf.file);
          if (!data) continue;
          await this.drive.uploadPdf(pdf.file, `${pdf.name}.pdf`, data);
          result.uploaded++;
        } else if (!pdf.present && remote) {
          await this.store.putPdf(pdf.file, await this.drive.downloadPdf(remote.driveId));
          result.downloaded++;
        }
      } catch (err) {
        if (this.fatal(err)) throw err;
        result.errors.push(err instanceof Error ? err.message : String(err));
      }
    }
    // After a full run the scores here are the scores in Drive, so a PDF that none of
    // them uses belongs to deleted scores.
    if (result.errors.length || result.waiting) return;
    for (const pdf of inDrive) {
      if (seen.has(pdf.file) || this.now() - pdf.createdAt < PDF_GRACE_MS) continue;
      try {
        await this.drive.trash(pdf.driveId);
      } catch (err) {
        if (this.fatal(err)) throw err;
        result.errors.push(err instanceof Error ? err.message : String(err));
      }
    }
  }

  private async apply(action: Action, result: SyncResult): Promise<void> {
    switch (action.type) {
      case 'upload': {
        const record = await this.store.loadRecord(action.id);
        if (!record) return;
        const name = `${record.name}.score.json`;
        const file = action.fileId
          ? await this.drive.update(action.fileId, name, record.text)
          : await this.drive.create(action.id, name, record.text);
        // The time of the uploaded text. A change during the upload is later than it and goes up next time.
        await this.store.setSync(action.id, { fileId: file.fileId, localAt: record.updatedAt, rev: file.rev });
        result.uploaded++;
        return;
      }
      case 'conflict': {
        if (await this.sameText(action.id, action.remote)) return;
        const record = await this.store.loadRecord(action.id);
        if (record) await this.store.addCopy(`${record.name} (conflict copy)`, record.text);
        await this.download(action.id, action.remote);
        result.conflicts++;
        return;
      }
      case 'download':
        await this.download(action.id, action.remote);
        result.downloaded++;
        return;
      case 'deleteLocal':
        await this.store.removeLocal(action.id);
        result.deleted++;
        return;
      case 'deleteRemote':
        await this.drive.trash(action.fileId);
        await this.store.forgetDeleted(action.id);
        result.deleted++;
        return;
      case 'forget':
        await this.store.forgetDeleted(action.id);
    }
  }

  /**
   * True when Drive has the same text as this device. Then both sides changed only on
   * paper: the page closed during an upload, after Drive took the text and before the
   * app stored the result. The sync is stored, and no conflict copy is needed.
   */
  private async sameText(id: string, remote: Remote): Promise<boolean> {
    const record = await this.store.loadRecord(id);
    if (!record || (await this.drive.download(remote.fileId)) !== record.text) return false;
    await this.store.setSync(id, { fileId: remote.fileId, localAt: record.updatedAt, rev: remote.rev });
    return true;
  }

  private async download(id: string, remote: Remote): Promise<void> {
    const text = await this.drive.download(remote.fileId);
    await this.store.putRemote(id, text, remote.modifiedAt, { fileId: remote.fileId, localAt: remote.modifiedAt, rev: remote.rev });
  }
}
