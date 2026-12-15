import type { Granted } from './auth';

/**
 * Sign-in by moving the page to Google and back, for the app on the iPhone or iPad Home
 * Screen. There the Google pop-up window cannot give its answer back to the app, so the
 * pop-up closes and the app never gets the access.
 */

/** The address of Google's sign-in page. Google sends the page back to redirectUri with the access in its # part. */
export function authUrl(p: { clientId: string; scope: string; redirectUri: string; state: string; hint: string | null }): string {
  const params = new URLSearchParams({
    client_id: p.clientId,
    redirect_uri: p.redirectUri,
    response_type: 'token',
    scope: p.scope,
    include_granted_scopes: 'true',
    state: p.state,
  });
  if (p.hint) params.set('login_hint', p.hint);
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

/**
 * Reads the answer of Google's sign-in page from the # part of the page address. Null
 * when the address has no answer. The state must be the one this device sent, so a page
 * address made by someone else cannot sign the app in to another account.
 */
export function readRedirect(hash: string, expectedState: string | null, scope: string): Granted | Error | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const token = params.get('access_token');
  const error = params.get('error');
  if (!token && !error) return null;
  if (!expectedState || params.get('state') !== expectedState) return new Error('The Google sign-in could not be checked. Try again.');
  if (error) return new Error(error === 'access_denied' ? 'Enerscore did not get access to Google Drive.' : `The Google sign-in failed (${error}).`);
  if (!(params.get('scope') ?? '').split(' ').includes(scope)) return new Error('Enerscore needs the Google Drive permission to keep your scores there.');
  return { token: token!, expiresInSec: Number(params.get('expires_in')) || 3600 };
}
