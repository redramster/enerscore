import { GoogleAuth } from '../google/auth';
import { fetchAccount, redirectForToken, requestToken, revoke, signInByRedirect, takeRedirect } from '../google/gis';

const KEY = 'enerscore.google';

/** The Google sign-in of this device, kept in localStorage between visits. */
export function createAuth(changed: () => void): GoogleAuth {
  return new GoogleAuth(
    {
      // On the Home Screen the page goes to Google and back; elsewhere a pop-up asks.
      requestToken: hint => (signInByRedirect() ? redirectForToken(hint) : requestToken(hint)),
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
    changed,
  );
}

/**
 * Takes the answer when the page has just come back from Google's sign-in page. It calls
 * the auth's changed callback at once, so call it only when the whole app is ready for that.
 */
export function finishSignIn(auth: GoogleAuth): void {
  const back = takeRedirect();
  if (back) void auth.finish(back);
}
