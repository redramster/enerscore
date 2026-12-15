import { describe, expect, it } from 'vitest';
import { authUrl, readRedirect } from './redirect';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';

describe('sign-in by redirect', () => {
  it('asks Google for a token for this page, with the state and the account hint', () => {
    const url = new URL(authUrl({ clientId: 'cid', scope: SCOPE, redirectUri: 'https://example.com/enerscore/', state: 's1', hint: 'dana@example.com' }));
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'cid',
      redirect_uri: 'https://example.com/enerscore/',
      response_type: 'token',
      scope: SCOPE,
      include_granted_scopes: 'true',
      state: 's1',
      login_hint: 'dana@example.com',
    });
  });

  it('finds no answer in an ordinary page address', () => {
    expect(readRedirect('', 's1', SCOPE)).toBeNull();
    expect(readRedirect('#something', 's1', SCOPE)).toBeNull();
  });

  it('takes the token from the answer', () => {
    const hash = `#state=s1&access_token=tok&token_type=Bearer&expires_in=3599&scope=${encodeURIComponent(`email ${SCOPE}`)}`;
    expect(readRedirect(hash, 's1', SCOPE)).toEqual({ token: 'tok', expiresInSec: 3599 });
  });

  it('refuses an answer with another state, or when this device sent none', () => {
    const hash = `#state=other&access_token=tok&expires_in=3599&scope=${encodeURIComponent(SCOPE)}`;
    expect(readRedirect(hash, 's1', SCOPE)).toBeInstanceOf(Error);
    expect(readRedirect(hash, null, SCOPE)).toBeInstanceOf(Error);
  });

  it('reports a refusal and a missing Drive permission', () => {
    expect((readRedirect('#state=s1&error=access_denied', 's1', SCOPE) as Error).message).toBe('Enerscore did not get access to Google Drive.');
    expect((readRedirect('#state=s1&access_token=tok&scope=email', 's1', SCOPE) as Error).message).toContain('Google Drive permission');
  });
});
