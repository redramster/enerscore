import { PopupClosed, type Account, type Granted } from './auth';
import { GOOGLE_CLIENT_ID, GOOGLE_SCOPE } from './config';

/** The part of Google Identity Services that the app uses. */
type TokenResponse = { access_token?: string; expires_in?: string | number; error?: string; error_description?: string };
type Gis = {
  accounts: {
    oauth2: {
      initTokenClient(config: {
        client_id: string;
        scope: string;
        prompt?: string;
        login_hint?: string;
        callback(response: TokenResponse): void;
        error_callback(error: { type: string }): void;
      }): { requestAccessToken(): void };
      hasGrantedAllScopes(response: TokenResponse, scope: string): boolean;
      revoke(token: string, done?: () => void): void;
    };
  };
};
declare const google: Gis;

let loading: Promise<void> | null = null;

/** Loads Google's sign-in script. Call it before the tap, so the tap can open the window at once. */
export function loadGoogle(): Promise<void> {
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      loading = null;   // try again on the next call
      reject(new Error('The app cannot reach Google. Check the network.'));
    };
    document.head.appendChild(script);
  });
  return loading;
}

export async function requestToken(hint: string | null): Promise<Granted> {
  await loadGoogle();
  return new Promise<Granted>((resolve, reject) => {
    google.accounts.oauth2
      .initTokenClient({
        client_id: GOOGLE_CLIENT_ID,
        scope: GOOGLE_SCOPE,
        // An empty prompt shows the consent screen the first time only.
        prompt: '',
        ...(hint ? { login_hint: hint } : {}),
        callback: response => {
          if (response.error || !response.access_token) {
            reject(new Error(response.error_description || response.error || 'Google gave no access.'));
          } else if (!google.accounts.oauth2.hasGrantedAllScopes(response, GOOGLE_SCOPE)) {
            reject(new Error('Enerscore needs the Google Drive permission to keep your scores there.'));
          } else {
            resolve({ token: response.access_token, expiresInSec: Number(response.expires_in) || 3600 });
          }
        },
        error_callback: error => {
          if (error.type === 'popup_closed') reject(new PopupClosed());
          else if (error.type === 'popup_failed_to_open') reject(new Error('The browser blocked the Google window.'));
          else reject(new Error('The Google sign-in failed.'));
        },
      })
      .requestAccessToken();
  });
}

/** Reads the name and email of the signed-in account from Drive. */
export async function fetchAccount(token: string): Promise<Account> {
  const response = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress,photoLink)', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`Google Drive did not answer (${response.status}). ${body?.error?.message ?? ''}`.trim());
  const account: Account = { name: String(body?.user?.displayName ?? ''), email: String(body?.user?.emailAddress ?? '') };
  if (typeof body?.user?.photoLink === 'string') account.picture = body.user.photoLink;
  return account;
}

export function revoke(token: string): void {
  if (typeof google !== 'undefined') google.accounts.oauth2.revoke(token);
}
