import type { GoogleAuth } from '../google/auth';
import { AuthExpired, Drive } from '../google/drive';
import { addScore, clearSync, deleteScore, forgetDeleted, listDeleted, listScores, loadRecord, putRemote, setSync } from '../library';
import { parseScore } from '../model';
import { Syncer, type SyncResult } from '../sync';
import { $ } from './dom';

export type SyncHost = {
  /** The id of the score in the editor, or null. */
  openId(): string | null;
  /** A sync changed the scores or their sync state. */
  changed(): void;
};

/** Runs the sync with Google Drive and shows its state on the list of scores. */
export function initSync(auth: GoogleAuth, host: SyncHost): { request(delayMs?: number): void; authChanged(): void } {
  const syncer = new Syncer(
    {
      list: () => listScores(),
      listDeleted: () => listDeleted(),
      loadRecord: id => loadRecord(id),
      setSync: (id, sync) => setSync(id, sync),
      putRemote: (id, text, updatedAt, sync) => putRemote(id, text, updatedAt, sync),
      addCopy: async (name, text) => void (await addScore({ ...parseScore(text), name })),
      removeLocal: id => deleteScore(id, undefined, { remember: false }),
      forgetDeleted: id => forgetDeleted(id),
    },
    new Drive(() => auth.token()),
    host.openId,
    err => err instanceof AuthExpired,
  );

  /** The email of the Google account that the stored Drive file ids belong to. */
  const ACCOUNT_KEY = 'enerscore.syncAccount';

  /** Returns false when the app does not know which account it talks to. */
  async function sameAccount(): Promise<boolean> {
    const email = auth.account?.email;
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

  let timer: number | undefined;
  let busy = false;
  let again = false;
  let last: SyncResult | null = null;
  let failure: string | null = null;
  let wasConnected = false;

  function render(): void {
    const connected = auth.token() !== null;
    let text = '';
    if (!connected) text = '';
    else if (busy) text = 'Syncing with Google Drive…';
    else if (failure) text = `Sync problem: ${failure}`;
    else if (last) {
      text = 'Synced with Google Drive.';
      if (last.conflicts) text += ` ${last.conflicts} score changed on two devices. The version of this device is kept as a "conflict copy".`;
      if (last.waiting) text += ' The open score has a newer version in Drive. It arrives when you close the score.';
    }
    $('syncStatus').textContent = text;
    $('syncStatus').hidden = text === '';
    $('syncStatus').classList.toggle('problem', connected && !busy && failure !== null);
    $('syncBtn').hidden = !connected;
    $<HTMLButtonElement>('syncBtn').disabled = busy;
  }

  async function run(): Promise<void> {
    if (auth.token() === null || !navigator.onLine) return render();
    if (busy) {
      again = true;   // a change arrived during the run
      return;
    }
    busy = true;
    render();
    try {
      if (await sameAccount()) {
        last = await syncer.run();
        failure = last.errors[0] ?? null;
      } else {
        failure = 'The app could not read the Google account.';
      }
    } catch (err) {
      if (err instanceof AuthExpired) auth.expire();
      else failure = err instanceof Error ? err.message : String(err);
    }
    busy = false;
    render();
    host.changed();
    if (again) {
      again = false;
      request();
    }
  }

  function request(delayMs = 0): void {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void run(), delayMs);
  }

  $('syncBtn').addEventListener('click', () => request());
  window.addEventListener('online', () => request());
  render();

  return {
    request,
    authChanged: () => {
      const connected = auth.token() !== null;
      if (connected && !wasConnected) request();
      wasConnected = connected;
      render();
    },
  };
}
