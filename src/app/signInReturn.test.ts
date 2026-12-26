// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GOOGLE_SCOPE } from '../google/config';
import { AppController } from './controller';

/** The app starts on the page address that Google sends it back to. */
function comeBack(answer: string): AppController {
  localStorage.setItem('enerscore.google', JSON.stringify({ name: 'Dana', email: 'dana@example.com' }));
  localStorage.setItem('enerscore.googleState', 's1');
  location.hash = `#state=s1&${answer}`;
  return new AppController();
}

describe('the app after the Google sign-in page sends it back', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (!url.includes('/about')) throw new Error('offline');
      return new Response(JSON.stringify({ user: { displayName: 'Dana', emailAddress: 'dana@example.com' } }));
    }));
  });

  it('starts, connects the account, and takes the token out of the address', async () => {
    const app = comeBack(`access_token=tok&expires_in=3599&scope=${encodeURIComponent(GOOGLE_SCOPE)}`);
    expect(app.getSnapshot().auth.state).toBe('connecting');
    expect(location.hash).toBe('');
    await vi.waitFor(() => expect(app.getSnapshot().auth.state).toBe('connected'));
    expect(app.getSnapshot().auth.account?.email).toBe('dana@example.com');
  });

  it('starts and shows the problem when Google gives no access', async () => {
    const app = comeBack('error=access_denied');
    await vi.waitFor(() => expect(app.getSnapshot().auth.problem).toBe('Enerscore did not get access to Google Drive.'));
    expect(app.getSnapshot().auth.state).toBe('expired');
  });
});
