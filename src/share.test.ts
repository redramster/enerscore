import { describe, expect, it, vi } from 'vitest';
import { deliver } from './share';

const blob = new Blob(['{}'], { type: 'application/json' });

function env(over: Partial<Parameters<typeof deliver>[2]> = {}) {
  return { touch: true, canShare: () => true, share: vi.fn(async () => {}), download: vi.fn(), ...over };
}

describe('deliver', () => {
  it('opens the share sheet on a touch device', async () => {
    const share = vi.fn(async (_file: File) => {});
    const e = env({ share });
    expect(await deliver(blob, 'a.score.json', e)).toBe('shared');
    const file = share.mock.calls[0][0];
    expect(file.name).toBe('a.score.json');
    expect(file.type).toBe('application/json');
    expect(e.download).not.toHaveBeenCalled();
  });

  it('downloads on a computer', async () => {
    const e = env({ touch: false });
    expect(await deliver(blob, 'a.score.json', e)).toBe('downloaded');
    expect(e.share).not.toHaveBeenCalled();
    expect(e.download).toHaveBeenCalledWith(blob, 'a.score.json');
  });

  it('downloads when the browser cannot share this file', async () => {
    const e = env({ canShare: () => false });
    expect(await deliver(blob, 'a.score.json', e)).toBe('downloaded');
  });

  it('does nothing more when the user closes the share sheet', async () => {
    const e = env({ share: vi.fn(async () => { throw new DOMException('closed', 'AbortError'); }) });
    expect(await deliver(blob, 'a.score.json', e)).toBe('cancelled');
    expect(e.download).not.toHaveBeenCalled();
  });

  it('downloads when the browser refuses to share', async () => {
    const e = env({ share: vi.fn(async () => { throw new DOMException('too late', 'NotAllowedError'); }) });
    expect(await deliver(blob, 'a.score.json', e)).toBe('downloaded');
    expect(e.download).toHaveBeenCalledTimes(1);
  });
});
