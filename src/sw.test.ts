import fs from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type FetchEvent = { request: { method: string; url: string; mode: string }; respondWith(r: Promise<unknown>): void };

/** Opens the page through the service worker, with a fake network. copy: the page in its offline copy. */
function openPage(network: () => Promise<unknown>, copy: unknown): Promise<unknown> {
  const handlers = new Map<string, (e: FetchEvent) => void>();
  const self = { addEventListener: (type: string, h: (e: FetchEvent) => void) => handlers.set(type, h), location: { origin: 'https://app.test' } };
  const source = fs.readFileSync('src/sw.template.js', 'utf8').replace('__CACHE__', 'c').replace('__FILES__', '[]');
  new Function('self', 'caches', 'fetch', source)(self, { match: async () => copy }, network);
  let answer!: Promise<unknown>;
  handlers.get('fetch')!({ request: { method: 'GET', url: 'https://app.test/enerscore/', mode: 'navigate' }, respondWith: r => (answer = r) });
  return answer;
}

const after = <T,>(ms: number, value: T) => () => new Promise<T>(resolve => setTimeout(() => resolve(value), ms));

describe('a page load through the service worker', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('takes the page from the network, also when that takes a moment', async () => {
    const page = openPage(after(2500, 'new page'), 'offline copy');
    await vi.advanceTimersByTimeAsync(2500);
    expect(await page).toBe('new page');
  });

  it('takes the offline copy at once without a network', async () => {
    expect(await openPage(() => Promise.reject(new Error('offline')), 'offline copy')).toBe('offline copy');
  });

  it('takes the offline copy after 3 seconds when the network does not answer', async () => {
    const shown = vi.fn();
    void openPage(() => new Promise(() => {}), 'offline copy').then(shown);
    await vi.advanceTimersByTimeAsync(2900);
    expect(shown).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(shown).toHaveBeenCalledWith('offline copy');
  });

  it('waits for a slow network when there is no offline copy', async () => {
    const page = openPage(after(10_000, 'new page'), undefined);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await page).toBe('new page');
  });
});
