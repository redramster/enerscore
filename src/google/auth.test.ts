import { describe, expect, it, vi } from 'vitest';
import { GoogleAuth, PopupClosed, type AuthDeps } from './auth';

const ACCOUNT = { name: 'Dana', email: 'dana@example.com' };

function setup(over: Partial<AuthDeps> = {}) {
  const store = new Map<string, string>();
  let time = 1_000_000;
  const deps: AuthDeps = {
    requestToken: vi.fn(async () => ({ token: 'tok-1', expiresInSec: 3600 })),
    fetchAccount: vi.fn(async () => ACCOUNT),
    revoke: vi.fn(),
    recall: () => store.get('account') ?? null,
    remember: value => (value === null ? store.delete('account') : store.set('account', value)),
    now: () => time,
    ...over,
  };
  const changed = vi.fn();
  const auth = new GoogleAuth(deps, changed);
  return { auth, deps, store, changed, advance: (ms: number) => (time += ms) };
}

describe('GoogleAuth', () => {
  it('starts signed out', () => {
    const { auth } = setup();
    expect(auth.state).toBe('signedOut');
    expect(auth.token()).toBeNull();
    expect(auth.account).toBeNull();
  });

  it('connects on sign-in and knows the account', async () => {
    const { auth, changed } = setup();
    await auth.connect();
    expect(auth.state).toBe('connected');
    expect(auth.token()).toBe('tok-1');
    expect(auth.account).toEqual(ACCOUNT);
    expect(changed).toHaveBeenCalled();
  });

  it('shows "connecting" while the Google window is open', async () => {
    let finish!: (v: { token: string; expiresInSec: number }) => void;
    const { auth } = setup({ requestToken: () => new Promise(resolve => (finish = resolve)) });
    const pending = auth.connect();
    expect(auth.state).toBe('connecting');
    finish({ token: 't', expiresInSec: 3600 });
    await pending;
    expect(auth.state).toBe('connected');
  });

  it('stays signed out with no error when the user closes the Google window', async () => {
    const { auth } = setup({ requestToken: async () => { throw new PopupClosed(); } });
    await auth.connect();
    expect(auth.state).toBe('signedOut');
    expect(auth.problem).toBeNull();
  });

  it('reports a problem when Google refuses', async () => {
    const { auth } = setup({ requestToken: async () => { throw new Error('access_denied'); } });
    await auth.connect();
    expect(auth.state).toBe('signedOut');
    expect(auth.problem).toContain('access_denied');
  });

  it('clears the problem on the next try', async () => {
    let fail = true;
    const { auth } = setup({
      requestToken: async () => {
        if (fail) throw new Error('boom');
        return { token: 't', expiresInSec: 3600 };
      },
    });
    await auth.connect();
    fail = false;
    await auth.connect();
    expect(auth.problem).toBeNull();
    expect(auth.state).toBe('connected');
  });

  it('is connected without an account when Drive does not answer, and says why', async () => {
    const { auth } = setup({ fetchAccount: async () => { throw new Error('Drive API is off'); } });
    await auth.connect();
    expect(auth.state).toBe('connected');
    expect(auth.account).toBeNull();
    expect(auth.problem).toContain('Drive API is off');
  });

  it('needs a reconnect when the access ends, one minute before the hour', async () => {
    const { auth, advance } = setup();
    await auth.connect();
    advance(3539_000);
    expect(auth.state).toBe('connected');
    advance(2_000);
    expect(auth.state).toBe('expired');
    expect(auth.token()).toBeNull();
    expect(auth.account).toEqual(ACCOUNT);
  });

  it('stays connected after a reload inside the hour', async () => {
    const first = setup();
    await first.auth.connect();
    const second = setup({ recall: first.deps.recall, remember: first.deps.remember });
    expect(second.auth.state).toBe('connected');
    expect(second.auth.token()).toBe('tok-1');
    expect(second.auth.account).toEqual(ACCOUNT);
  });

  it('remembers the account after a reload past the hour and asks to reconnect', async () => {
    const first = setup();
    await first.auth.connect();
    const second = setup({ recall: first.deps.recall, remember: first.deps.remember, now: () => 1_000_000 + 3600_000 });
    expect(second.auth.state).toBe('expired');
    expect(second.auth.account).toEqual(ACCOUNT);
  });

  it('does not remember a token that Google refused', async () => {
    const first = setup();
    await first.auth.connect();
    first.auth.expire();
    const second = setup({ recall: first.deps.recall, remember: first.deps.remember });
    expect(second.auth.state).toBe('expired');
  });

  it('reconnects with the remembered account as a hint', async () => {
    const { auth, deps, advance } = setup();
    await auth.connect();
    advance(3600_000);
    await auth.connect();
    expect(deps.requestToken).toHaveBeenNthCalledWith(1, null);
    expect(deps.requestToken).toHaveBeenNthCalledWith(2, ACCOUNT.email);
    expect(auth.state).toBe('connected');
  });

  it('stays "expired" when a reconnect fails', async () => {
    let fail = false;
    const { auth, advance } = setup({
      requestToken: async () => {
        if (fail) throw new PopupClosed();
        return { token: 't', expiresInSec: 3600 };
      },
    });
    await auth.connect();
    advance(3600_000);
    fail = true;
    await auth.connect();
    expect(auth.state).toBe('expired');
  });

  it('forgets the account and withdraws the access on sign-out', async () => {
    const { auth, deps, store } = setup();
    await auth.connect();
    auth.signOut();
    expect(auth.state).toBe('signedOut');
    expect(auth.account).toBeNull();
    expect(store.size).toBe(0);
    expect(deps.revoke).toHaveBeenCalledWith('tok-1');
  });

  it('needs a reconnect when Google says that the access ended early', async () => {
    const { auth } = setup();
    await auth.connect();
    auth.expire();
    expect(auth.state).toBe('expired');
    expect(auth.token()).toBeNull();
  });

  it('ignores a broken remembered account', () => {
    const { auth } = setup({ recall: () => '{oops' });
    expect(auth.state).toBe('signedOut');
  });

  it('does not open a second Google window while one is open', async () => {
    let finish!: (v: { token: string; expiresInSec: number }) => void;
    const requestToken = vi.fn(() => new Promise<{ token: string; expiresInSec: number }>(resolve => (finish = resolve)));
    const { auth } = setup({ requestToken });
    const a = auth.connect();
    const b = auth.connect();
    finish({ token: 't', expiresInSec: 3600 });
    await Promise.all([a, b]);
    expect(requestToken).toHaveBeenCalledTimes(1);
  });

  it('takes a token that came back with the page from Google', async () => {
    const { auth, deps } = setup();
    await auth.finish({ token: 'tok-r', expiresInSec: 3600 });
    expect(auth.state).toBe('connected');
    expect(auth.token()).toBe('tok-r');
    expect(auth.account).toEqual(ACCOUNT);
    expect(deps.requestToken).not.toHaveBeenCalled();
  });

  it('shows the problem when the answer from Google is a failure', async () => {
    const { auth } = setup();
    await auth.finish(new Error('The Google sign-in could not be checked. Try again.'));
    expect(auth.state).toBe('signedOut');
    expect(auth.problem).toBe('The Google sign-in could not be checked. Try again.');
  });
});
