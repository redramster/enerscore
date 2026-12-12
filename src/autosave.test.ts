import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Autosaver } from './autosave';

describe('Autosaver', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('writes once, one second after the last change', async () => {
    const write = vi.fn(async () => {});
    const saver = new Autosaver(() => 'score', write, 1000);
    saver.schedule();
    await vi.advanceTimersByTimeAsync(600);
    saver.schedule();
    await vi.advanceTimersByTimeAsync(999);
    expect(write).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith('score');
  });

  it('writes at once on flush, and not again when the timer ends', async () => {
    const write = vi.fn(async () => {});
    const saver = new Autosaver(() => 'score', write, 1000);
    saver.schedule();
    await saver.flush();
    expect(write).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('writes nothing on flush when there is no change', async () => {
    const write = vi.fn(async () => {});
    const saver = new Autosaver(() => 'score', write, 1000);
    await saver.flush();
    expect(write).not.toHaveBeenCalled();
  });

  it('writes nothing when there is no score', async () => {
    const write = vi.fn(async () => {});
    const saver = new Autosaver<string>(() => null, write, 1000);
    saver.schedule();
    await saver.flush();
    expect(write).not.toHaveBeenCalled();
  });

  it('reports a refused write and does not fail', async () => {
    const failed = vi.fn();
    const saver = new Autosaver(() => 'score', async () => { throw new Error('storage blocked'); }, 1000, failed);
    saver.schedule();
    await expect(saver.flush()).resolves.toBeUndefined();
    expect(failed).toHaveBeenCalledTimes(1);
  });
});
