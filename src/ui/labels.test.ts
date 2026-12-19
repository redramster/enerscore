import { describe, expect, it } from 'vitest';
import type { Entry } from '../library';
import { initial, rowDetails, rowNote, syncText, versionLabel } from './labels';

const entry = (over: Partial<Entry> = {}): Entry => ({
  id: 'a', name: 'A', arrangement: 'single', pages: 1, updatedAt: 2000, exportedAt: null, sync: null, versionedAt: null, file: null, ...over,
});
const result = { uploaded: 0, downloaded: 0, deleted: 0, conflicts: 0, waiting: 0, errors: [] };

describe('rowNote', () => {
  it('shows the export state without a Google account', () => {
    expect(rowNote(entry(), false).text).toBe('Not exported');
    expect(rowNote(entry({ exportedAt: 2000 }), false).text).toBe('Exported');
  });
  it('shows the sync state with a Google account', () => {
    expect(rowNote(entry(), true)).toEqual({ text: 'Not synced yet', tone: 'stale' });
    expect(rowNote(entry({ sync: { fileId: 'f', localAt: 2000, rev: 'r' } }), true)).toEqual({ text: 'In Google Drive', tone: 'current' });
    expect(rowNote(entry({ sync: { fileId: 'f', localAt: 1000, rev: 'r' } }), true).text).toBe('Not synced yet');
  });
});

describe('syncText', () => {
  const idle = { connected: true, busy: false, failure: null, last: null, lastAt: null };
  it('tells each state', () => {
    expect(syncText(idle)).toEqual({ text: 'Not synced yet.', tone: 'idle' });
    expect(syncText({ ...idle, busy: true }).tone).toBe('busy');
    expect(syncText({ ...idle, failure: 'Google Drive error 500' })).toEqual({ text: 'Sync problem: Google Drive error 500', tone: 'problem' });
    expect(syncText({ ...idle, last: result, lastAt: Date.now() }).text).toMatch(/^Synced with Google Drive at /);
  });
  it('explains a conflict copy and a waiting change', () => {
    const text = syncText({ ...idle, last: { ...result, conflicts: 1, waiting: 1 }, lastAt: Date.now() }).text;
    expect(text).toContain('conflict copy');
    expect(text).toContain('when you close the score');
  });
});

describe('small labels', () => {
  it('formats the version', () => {
    expect(versionLabel('2026-12-13.6c54db8')).toBe('2026-12-13 · 6c54db8');
    expect(versionLabel('dev')).toBe('dev');
  });
  it('takes the first letter of the name, then of the email', () => {
    expect(initial('dana', 'x@y.z')).toBe('D');
    expect(initial('', 'ram@y.z')).toBe('R');
    expect(initial('', '')).toBe('?');
  });
});

describe('PDF rows', () => {
  it('say PDF, and sync like scores', () => {
    const pdf = entry({ file: 'f', pages: 3 });
    expect(rowNote(pdf, true)).toEqual({ text: 'Not synced yet', tone: 'stale' });
    expect(rowDetails(pdf)).toMatch(/^PDF · 3 pages · /);
  });
});
