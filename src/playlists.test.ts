import { describe, expect, it } from 'vitest';
import { matchesSearch, moveItem, placeInPlaylist, playlistItems, withScore, withScores, type Playlist } from './playlists';

const list: Playlist = { id: 'p', name: 'Gig', scoreIds: ['a', 'b', 'c'], updatedAt: 1 };

describe('playlists', () => {
  it('moves an item up or down the order', () => {
    expect(moveItem(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveItem(['a', 'b', 'c', 'd'], 3, 0)).toEqual(['d', 'a', 'b', 'c']);
    expect(moveItem(['a', 'b'], 1, 9)).toEqual(['a', 'b']);
  });

  it('adds a score at the end once, and takes it out', () => {
    expect(withScore(list, 'd', true, 5)).toEqual({ ...list, scoreIds: ['a', 'b', 'c', 'd'], updatedAt: 5 });
    expect(withScore(list, 'a', true, 5)).toBe(list);
    expect(withScore(list, 'b', false, 5).scoreIds).toEqual(['a', 'c']);
  });

  it('adds many scores at the end, in the order they were picked, and skips ones already in it', () => {
    expect(withScores(list, ['e', 'b', 'd'], 5)).toEqual({ ...list, scoreIds: ['a', 'b', 'c', 'e', 'd'], updatedAt: 5 });
    expect(withScores(list, [], 5)).toBe(list);
  });

  it('lists the scores that exist, in the playlist order', () => {
    const entries = [{ id: 'c', name: 'C' }, { id: 'a', name: 'A' }];
    expect(playlistItems(list, entries).map(e => e.name)).toEqual(['A', 'C']);
  });

  it('finds names by every word, with no case and no accents', () => {
    expect(matchesSearch('Clair de Lune', 'lune')).toBe(true);
    expect(matchesSearch('Clair de Lune', 'CLAIR lune')).toBe(true);
    expect(matchesSearch('Für Elise', 'fur')).toBe(true);
    expect(matchesSearch('אקדא', 'אק')).toBe(true);
    expect(matchesSearch('Clair de Lune', 'moon')).toBe(false);
    expect(matchesSearch('Anything', '  ')).toBe(true);
  });
});

describe('placeInPlaylist', () => {
  const list: Playlist = { id: 'p', name: 'Gig', scoreIds: ['a', 'gone', 'b', 'c'], updatedAt: 0 };
  const entries = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'x' }];

  it('gives the scores before and after, skipping deleted scores', () => {
    expect(placeInPlaylist(list, entries, 'b')).toEqual({ index: 1, count: 3, prev: { id: 'a' }, next: { id: 'c' } });
  });

  it('has no score before the first or after the last', () => {
    expect(placeInPlaylist(list, entries, 'a')).toMatchObject({ index: 0, prev: null, next: { id: 'b' } });
    expect(placeInPlaylist(list, entries, 'c')).toMatchObject({ index: 2, prev: { id: 'b' }, next: null });
  });

  it('is null for a score that is not in the playlist', () => {
    expect(placeInPlaylist(list, entries, 'x')).toBeNull();
  });
});
