import type { Deleted, SyncInfo } from './library';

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

export type SyncDrive = {
  list(): Promise<Remote[]>;
  download(fileId: string): Promise<string>;
  create(scoreId: string, name: string, text: string): Promise<{ fileId: string; rev: string }>;
  update(fileId: string, name: string, text: string): Promise<{ fileId: string; rev: string }>;
  trash(fileId: string): Promise<void>;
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
};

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
      if (changesLocal && action.id === this.openId()) {
        result.waiting++;
        continue;
      }
      try {
        await this.apply(action, result);
      } catch (err) {
        if (this.fatal(err)) throw err;
        result.errors.push(err instanceof Error ? err.message : String(err));
      }
    }
    return result;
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

  private async download(id: string, remote: Remote): Promise<void> {
    const text = await this.drive.download(remote.fileId);
    await this.store.putRemote(id, text, remote.modifiedAt, { fileId: remote.fileId, localAt: remote.modifiedAt, rev: remote.rev });
  }
}
