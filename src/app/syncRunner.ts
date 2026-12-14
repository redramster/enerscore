import type { GoogleAuth } from '../google/auth';
import { AuthExpired, Drive } from '../google/drive';
import { addScore, applyPlaylists, clearSync, deleteScore, forgetDeleted, hasFile, listDeleted, listScores, loadFile, loadRecord, playlistState, putFile, putRemote, setSync } from '../library';
import { parseScore } from '../model';
import { Syncer, type SyncResult } from '../sync';

export type SyncView = {
  connected: boolean;
  busy: boolean;
  failure: string | null;
  last: SyncResult | null;
  /** Time of the last sync that finished, or null. */
  lastAt: number | null;
};

/** The email of the Google account that the stored Drive file ids belong to. */
const ACCOUNT_KEY = 'enerscore.syncAccount';

/** Decides when to sync with Google Drive and keeps the state of the last run. */
export class SyncRunner {
  private readonly syncer: Syncer;
  private timer: number | undefined;
  private busy = false;
  private again = false;
  private last: SyncResult | null = null;
  private lastAt: number | null = null;
  private failure: string | null = null;
  private wasConnected = false;

  /** changed(scores): the state changed. scores: the stored scores may have changed too. */
  constructor(
    private readonly auth: GoogleAuth,
    openId: () => string | null,
    private readonly changed: (scores: boolean) => void,
  ) {
    this.syncer = new Syncer(
      {
        list: () => listScores(),
        listDeleted: () => listDeleted(),
        loadRecord: id => loadRecord(id),
        setSync: (id, sync) => setSync(id, sync),
        putRemote: (id, text, updatedAt, sync) => putRemote(id, text, updatedAt, sync),
        addCopy: async (name, text) => void (await addScore({ ...parseScore(text), name })),
        removeLocal: id => deleteScore(id, undefined, { remember: false }),
        forgetDeleted: id => forgetDeleted(id),
        pdfs: async () =>
          Promise.all((await listScores()).filter(e => e.file).map(async e => ({ file: e.file!, name: e.name, present: await hasFile(e.file!) }))),
        loadPdf: file => loadFile(file),
        putPdf: (file, data) => putFile(file, data),
        playlistState: () => playlistState(),
        applyPlaylists: (before, after) => applyPlaylists(before, after),
      },
      new Drive(() => auth.token()),
      openId,
      err => err instanceof AuthExpired,
    );
    window.addEventListener('online', () => this.request());
  }

  view(): SyncView {
    return { connected: this.auth.token() !== null, busy: this.busy, failure: this.failure, last: this.last, lastAt: this.lastAt };
  }

  request(delayMs = 0): void {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.run(), delayMs);
  }

  /** Call when the sign-in state may have changed. A new connection starts a sync. */
  authChanged(): void {
    const connected = this.auth.token() !== null;
    if (connected && !this.wasConnected) this.request();
    this.wasConnected = connected;
  }

  /**
   * The stored Drive file ids belong to one Google account. With another account the
   * files do not exist, and a sync would delete the scores here. So a new account
   * makes the app forget the ids. Returns false when the account is not known.
   */
  private async sameAccount(): Promise<boolean> {
    const email = this.auth.account?.email;
    if (!email) return false;
    let before: string | null = null;
    try {
      before = localStorage.getItem(ACCOUNT_KEY);
    } catch {
      // Treat the account as new.
    }
    if (before !== email) {
      await clearSync();
      try {
        localStorage.setItem(ACCOUNT_KEY, email);
      } catch {
        // The next run clears again, which is safe.
      }
    }
    return true;
  }

  private async run(): Promise<void> {
    if (this.auth.token() === null || !navigator.onLine) return;
    if (this.busy) {
      this.again = true;   // a change arrived during the run
      return;
    }
    this.busy = true;
    this.changed(false);
    try {
      if (await this.sameAccount()) {
        this.last = await this.syncer.run();
        this.lastAt = Date.now();
        this.failure = this.last.errors[0] ?? null;
      } else {
        this.failure = 'The app could not read the Google account.';
      }
    } catch (err) {
      if (err instanceof AuthExpired) this.auth.expire();
      else this.failure = err instanceof Error ? err.message : String(err);
    }
    this.busy = false;
    this.changed(true);
    if (this.again) {
      this.again = false;
      this.request();
    }
  }
}
