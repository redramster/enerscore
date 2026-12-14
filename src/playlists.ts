/**
 * Playlists: named, ordered lists of scores. A playlist holds score ids, so one score can
 * be in many playlists, and a change to a score shows in all of them.
 */

export type Playlist = {
  id: string;
  name: string;
  /** The scores in playing order. */
  scoreIds: string[];
  /** Time of the last change, in milliseconds. */
  updatedAt: number;
};

/** The list with one item moved from one place to another. */
export function moveItem<T>(items: T[], from: number, to: number): T[] {
  const out = items.slice();
  if (from < 0 || from >= out.length) return out;
  const [item] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(to, out.length)), 0, item);
  return out;
}

/** The playlist with the score added at the end, or taken out. */
export function withScore(list: Playlist, scoreId: string, member: boolean, now = Date.now()): Playlist {
  const has = list.scoreIds.includes(scoreId);
  if (has === member) return list;
  return { ...list, scoreIds: member ? [...list.scoreIds, scoreId] : list.scoreIds.filter(id => id !== scoreId), updatedAt: now };
}

/** The playlist with the scores added at its end, in the given order. Scores already in it stay where they are. */
export function withScores(list: Playlist, scoreIds: string[], now = Date.now()): Playlist {
  return scoreIds.reduce((l, id) => withScore(l, id, true, now), list);
}

/** The items of a playlist that still exist, in its order. A deleted score is left out. */
export function playlistItems<T extends { id: string }>(list: Playlist, entries: T[]): T[] {
  const byId = new Map(entries.map(e => [e.id, e]));
  return list.scoreIds.map(id => byId.get(id)).filter((e): e is T => e !== undefined);
}

/** Text for comparing in a search: no case, and no accents (é matches e). */
const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();

/** True when every word of the search is in the name. An empty search matches every name. */
export function matchesSearch(name: string, search: string): boolean {
  const target = fold(name);
  return fold(search).split(/\s+/).filter(Boolean).every(word => target.includes(word));
}
