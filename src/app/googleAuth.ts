import { GoogleAuth } from '../google/auth';
import { fetchAccount, redirectForToken, requestToken, revoke, signInByRedirect, takeRedirect } from '../google/gis';

const KEY = 'enerscore.google';

/** The Google sign-in of this device, kept in localStorage between visits. */
export function createAuth(changed: () => void): GoogleAuth {
  const auth = new GoogleAuth(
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
  const carried = takeProblem();
  if (carried) auth.problem = carried;
  const back = takeRedirect();
  // In the Home Screen app, iOS can show a white page after a load that comes back from
  // another site, until the user leaves the app and opens it again (WebKit bug 249967).
  // The page still runs, so it keeps the access, and then loads itself again from its own site.
  if (back) void auth.finish(back).then(() => {
    carryProblem(auth.problem);
    location.reload();
  });
  return auth;
}

/** Keeps a sign-in failure over the reload, so the user still sees it. */
const PROBLEM_KEY = 'enerscore.googleProblem';

function carryProblem(problem: string | null): void {
  try {
    if (problem) sessionStorage.setItem(PROBLEM_KEY, problem);
  } catch {
    // The failure then shows as a plain "Reconnect".
  }
}

function takeProblem(): string | null {
  try {
    const problem = sessionStorage.getItem(PROBLEM_KEY);
    sessionStorage.removeItem(PROBLEM_KEY);
    return problem;
  } catch {
    return null;
  }
}
