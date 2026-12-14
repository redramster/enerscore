import type { SyncView } from '../app/syncRunner';
import { exportState, type Entry } from '../library';

const EXPORT_NOTE = { never: 'Not exported', stale: 'Changed since export', current: 'Exported' } as const;

/** The note at the end of a row. With a Google account it is the sync state. Without one it is the export state. */
export function rowNote(entry: Entry, cloud: boolean): { text: string; tone: 'current' | 'stale' | 'never' } {
  if (entry.file) return { text: 'On this device', tone: 'current' };   // PDFs do not sync or export yet
  if (cloud || entry.sync) {
    const synced = entry.sync !== null && entry.updatedAt <= entry.sync.localAt;
    return synced ? { text: 'In Google Drive', tone: 'current' } : { text: 'Not synced yet', tone: 'stale' };
  }
  const state = exportState(entry);
  return { text: EXPORT_NOTE[state], tone: state };
}

export function rowDetails(entry: Entry): string {
  const when = new Date(entry.updatedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  const staves = entry.file ? 'PDF' : entry.arrangement === 'piano' ? 'Piano' : '1 stave';
  return `${staves} · ${entry.pages} ${entry.pages === 1 ? 'page' : 'pages'} · ${when}`;
}

/** The sync line in the account menu. */
export function syncText(sync: SyncView): { text: string; tone: 'busy' | 'problem' | 'ok' | 'idle' } {
  if (sync.busy) return { text: 'Syncing with Google Drive…', tone: 'busy' };
  if (sync.failure) return { text: `Sync problem: ${sync.failure}`, tone: 'problem' };
  if (!sync.last || sync.lastAt === null) return { text: 'Not synced yet.', tone: 'idle' };
  const time = new Date(sync.lastAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  let text = `Synced with Google Drive at ${time}.`;
  if (sync.last.conflicts) text += ` ${sync.last.conflicts} score changed on two devices. This device's version is kept as a "conflict copy".`;
  if (sync.last.waiting) text += ' The open score has a newer version in Drive. It arrives when you close the score.';
  return { text, tone: 'ok' };
}

/** "2026-12-13.6c54db8" → "2026-12-13 · 6c54db8". */
export function versionLabel(version: string): string {
  return version.replace('.', ' · ');
}

/** The letter in the account circle when there is no photo. */
export function initial(name: string, email: string): string {
  return (name.trim() || email.trim() || '?').charAt(0).toUpperCase();
}
