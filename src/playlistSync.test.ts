import { describe, expect, it } from 'vitest';
import { GONE_KEEP_MS, mergePlaylists, parsePlaylists, playlistsText, type PlaylistState } from './playlistSync';
import type { Playlist } from './playlists';

const list = (id: string, updatedAt: number, scoreIds = ['s1'], name = id): Playlist => ({ id, name, scoreIds, updatedAt });
const state = (playlists: Playlist[], deleted: { id: string; deletedAt: number }[] = []): PlaylistState => ({ playlists, deleted });
const NOW = 10 * GONE_KEEP_MS;

describe('mergePlaylists', () => {
  it('keeps the playlists of both sides', () => {
    const merged = mergePlaylists(state([list('a', 1)]), state([list('b', 2)]), NOW);
    expect(merged.playlists.map(p => p.id)).toEqual(['a', 'b']);
  });

  it('takes the newer copy of a playlist that changed on both sides', () => {
    const here = list('a', 5, ['s1', 's2'], 'Gig');
    const there = list('a', 9, ['s2', 's1'], 'Gig night');
    expect(mergePlaylists(state([here]), state([there]), NOW).playlists).toEqual([there]);
    expect(mergePlaylists(state([there]), state([here]), NOW).playlists).toEqual([there]);
  });

  it('removes a playlist that was deleted after its last change', () => {
    const merged = mergePlaylists(state([list('a', NOW - 5)]), state([], [{ id: 'a', deletedAt: NOW - 4 }]), NOW);
    expect(merged.playlists).toEqual([]);
    expect(merged.deleted).toEqual([{ id: 'a', deletedAt: NOW - 4 }]);
  });

  it('keeps a playlist that changed after it was deleted elsewhere', () => {
    const merged = mergePlaylists(state([list('a', NOW - 3)]), state([], [{ id: 'a', deletedAt: NOW - 4 }]), NOW);
    expect(merged.playlists.map(p => p.id)).toEqual(['a']);
    expect(merged.deleted).toEqual([]);
  });

  it('forgets old deletions', () => {
    const merged = mergePlaylists(state([], [{ id: 'old', deletedAt: NOW - GONE_KEEP_MS - 1 }, { id: 'new', deletedAt: NOW - 1 }]), state([]), NOW);
    expect(merged.deleted).toEqual([{ id: 'new', deletedAt: NOW - 1 }]);
  });
});

describe('the playlists file', () => {
  it('reads back what it wrote, and writes the same text for the same playlists', () => {
    const s = state([list('b', 2), list('a', 1)], [{ id: 'c', deletedAt: 3 }]);
    const text = playlistsText(s);
    expect(parsePlaylists(text)).toEqual(state([list('a', 1), list('b', 2)], [{ id: 'c', deletedAt: 3 }]));
    expect(playlistsText(parsePlaylists(text))).toBe(text);
  });

  it('skips entries it cannot read', () => {
    const text = JSON.stringify({ version: 1, playlists: [list('a', 1), { id: 'x' }, null], deleted: [{ id: 'd' }, { id: 'e', deletedAt: 4 }] });
    expect(parsePlaylists(text)).toEqual(state([list('a', 1)], [{ id: 'e', deletedAt: 4 }]));
    expect(parsePlaylists('not json')).toEqual(state([]));
  });
});
