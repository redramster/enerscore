import { GoogleAuth } from '../google/auth';
import { fetchAccount, loadGoogle, requestToken, revoke } from '../google/gis';
import { $ } from './dom';

const KEY = 'enerscore.google';

/** The Google account line on the list of scores. */
export function initAccount(changed: () => void): GoogleAuth {
  const button = $<HTMLButtonElement>('accountBtn');
  const auth = new GoogleAuth(
    {
      requestToken,
      fetchAccount,
      revoke,
      recall: () => {
        try {
          return localStorage.getItem(KEY);
        } catch {
          return null;
        }
      },
      remember: value => {
        try {
          if (value === null) localStorage.removeItem(KEY);
          else localStorage.setItem(KEY, value);
        } catch {
          // The account is then asked for again after a reload.
        }
      },
      now: () => Date.now(),
    },
    render,
  );

  function render(): void {
    const state = auth.state;
    const who = auth.account?.email || 'Google';
    $('accountText').textContent = {
      signedOut: 'Sign in to keep your scores in your Google Drive.',
      connecting: 'Waiting for Google…',
      connected: `Signed in as ${who}.`,
      expired: `${who}: the access has ended.`,
    }[state];
    button.textContent = state === 'expired' ? 'Reconnect' : 'Sign in with Google';
    button.hidden = state === 'connected';
    button.disabled = state === 'connecting';
    $('accountOut').hidden = state === 'signedOut' || state === 'connecting';
    $('accountProblem').textContent = auth.problem ?? '';
    $('accountProblem').hidden = auth.problem === null;
    changed();
  }

  // The browser lets a page open a window only during a tap, so the script must be there before the tap.
  void loadGoogle().catch(() => {});
  button.addEventListener('click', () => void auth.connect());
  $('accountOut').addEventListener('click', () => auth.signOut());
  // The access ends by time, with no event.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) render();
  });
  window.setInterval(render, 60_000);
  render();
  return auth;
}
