import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearDraft, DraftSaver, readDraft, writeDraft, type Draft } from './draft';
import { createScore } from './model';

function sample(name = 'Prelude'): Draft {
  const score = createScore(name, 'piano', 3);
  score.pages[0].strokes.push({ width: 0.6, points: [1, 2, 3, 4] });
  return { score, dirty: true };
}

describe('draft storage', () => {
  it('has no draft at first', async () => {
    expect(await readDraft(new IDBFactory())).toBeNull();
  });

  it('restores a written draft with its unsaved-changes flag', async () => {
    const idb = new IDBFactory();
    await writeDraft(sample(), idb);
    expect(await readDraft(idb)).toEqual(sample());
    await writeDraft({ ...sample(), dirty: false }, idb);
    expect((await readDraft(idb))!.dirty).toBe(false);
  });

  it('keeps one draft only: a new score replaces the old one', async () => {
    const idb = new IDBFactory();
    await writeDraft(sample('First'), idb);
    await writeDraft(sample('Second'), idb);
    expect((await readDraft(idb))!.score.name).toBe('Second');
  });

  it('removes the draft on clear', async () => {
    const idb = new IDBFactory();
    await writeDraft(sample(), idb);
    await clearDraft(idb);
    expect(await readDraft(idb)).toBeNull();
  });

  it('gives no draft when the stored data is broken', async () => {
    const idb = new IDBFactory();
    await writeDraft({ score: { ...sample().score, pages: [] }, dirty: true }, idb);
    expect(await readDraft(idb)).toBeNull();
  });
});

describe('DraftSaver', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('writes once, one second after the last change', async () => {
    const write = vi.fn(async () => {});
    const saver = new DraftSaver(() => sample(), write, 1000);
    saver.schedule();
    await vi.advanceTimersByTimeAsync(600);
    saver.schedule();
    await vi.advanceTimersByTimeAsync(999);
    expect(write).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith(sample());
  });

  it('writes at once on flush, and not again when the timer ends', async () => {
    const write = vi.fn(async () => {});
    const saver = new DraftSaver(() => sample(), write, 1000);
    saver.schedule();
    await saver.flush();
    expect(write).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('writes nothing when there is no score', async () => {
    const write = vi.fn(async () => {});
    const saver = new DraftSaver(() => null, write, 1000);
    saver.schedule();
    await vi.advanceTimersByTimeAsync(1000);
    await saver.flush();
    expect(write).not.toHaveBeenCalled();
  });

  it('does not fail when the browser refuses the write', async () => {
    const saver = new DraftSaver(() => sample(), async () => { throw new Error('storage blocked'); }, 1000);
    await expect(saver.flush()).resolves.toBeUndefined();
  });
});
