import type { Playlist } from './playlists';

/** A deleted playlist, kept for a while so that the deletion reaches the other devices. */
export type GonePlaylist = { id: string; deletedAt: number };
export type PlaylistState = { playlists: Playlist[]; deleted: GonePlaylist[] };

/** A deletion is forgotten after this long. A device that is off for longer can bring the playlist back. */
export const GONE_KEEP_MS = 180 * 24 * 60 * 60 * 1000;

/**
 * Merges this device's playlists with the ones in Drive. For each playlist the newer copy
 * wins, so a change made on one device replaces the same playlist everywhere. A deletion
 * wins over a copy that has not changed since.
 */
export function mergePlaylists(here: PlaylistState, there: PlaylistState, now: number): PlaylistState {
  const lists = new Map<string, Playlist>();
  for (const p of [...here.playlists, ...there.playlists]) {
    const have = lists.get(p.id);
    if (!have || p.updatedAt > have.updatedAt) lists.set(p.id, p);
  }
  const gone = new Map<string, number>();
  for (const d of [...here.deleted, ...there.deleted]) {
    if (now - d.deletedAt > GONE_KEEP_MS) continue;
    gone.set(d.id, Math.max(gone.get(d.id) ?? 0, d.deletedAt));
  }
  for (const [id, deletedAt] of gone) {
    const p = lists.get(id);
    if (!p) continue;
    if (deletedAt >= p.updatedAt) lists.delete(id);
    else gone.delete(id);   // changed after the deletion: the playlist stays
  }
  return sortState({ playlists: [...lists.values()], deleted: [...gone].map(([id, deletedAt]) => ({ id, deletedAt })) });
}

const byId = <T extends { id: string }>(a: T, b: T) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const sortState = (s: PlaylistState): PlaylistState => ({ playlists: [...s.playlists].sort(byId), deleted: [...s.deleted].sort(byId) });

/** The text of the playlists file in Drive. The same playlists always give the same text. */
export function playlistsText(s: PlaylistState): string {
  const sorted = sortState(s);
  return JSON.stringify({
    version: 1,
    playlists: sorted.playlists.map(p => ({ id: p.id, name: p.name, scoreIds: p.scoreIds, updatedAt: p.updatedAt })),
    deleted: sorted.deleted.map(d => ({ id: d.id, deletedAt: d.deletedAt })),
  });
}

const isList = (p: unknown): p is Playlist => {
  const o = p as Playlist | null;
  return !!o && typeof o.id === 'string' && typeof o.name === 'string' && Array.isArray(o.scoreIds) && o.scoreIds.every(s => typeof s === 'string') && Number.isFinite(o.updatedAt);
};
const isGone = (d: unknown): d is GonePlaylist => {
  const o = d as GonePlaylist | null;
  return !!o && typeof o.id === 'string' && Number.isFinite(o.deletedAt);
};

/** Reads the playlists file. Entries it cannot read are left out, and an unreadable file gives no playlists. */
export function parsePlaylists(text: string): PlaylistState {
  try {
    const doc = JSON.parse(text);
    const playlists = (Array.isArray(doc?.playlists) ? doc.playlists : []).filter(isList).map((p: Playlist) => ({ id: p.id, name: p.name, scoreIds: p.scoreIds, updatedAt: p.updatedAt }));
    const deleted = (Array.isArray(doc?.deleted) ? doc.deleted : []).filter(isGone).map((d: GonePlaylist) => ({ id: d.id, deletedAt: d.deletedAt }));
    return sortState({ playlists, deleted });
  } catch {
    return { playlists: [], deleted: [] };
  }
}
