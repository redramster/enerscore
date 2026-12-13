import { GoogleAuth } from '../google/auth';
import { fetchAccount, requestToken, revoke } from '../google/gis';

const KEY = 'enerscore.google';

/** The Google sign-in of this device, kept in localStorage between visits. */
export function createAuth(changed: () => void): GoogleAuth {
  return new GoogleAuth(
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
    changed,
  );
}
