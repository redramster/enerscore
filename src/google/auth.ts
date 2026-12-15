export type Account = { name: string; email: string; /** Address of the account photo. */ picture?: string };
export type Granted = { token: string; expiresInSec: number };

/** The user closed the Google window. It is not an error to report. */
export class PopupClosed extends Error {
  constructor() {
    super('The Google window was closed.');
  }
}

export type AuthDeps = {
  /** Opens the Google window. hint: the email of the account to reconnect, or null. */
  requestToken(hint: string | null): Promise<Granted>;
  fetchAccount(token: string): Promise<Account>;
  revoke(token: string): void;
  recall(): string | null;
  remember(value: string | null): void;
  now(): number;
};

/**
 * signedOut: no account. connecting: the Google window is open.
 * connected: the app has access. expired: the account is known, and the access ended.
 */
export type AuthState = 'signedOut' | 'connecting' | 'connected' | 'expired';

/** The access ends this long before Google's own end time, so a request in progress does not fail. */
const MARGIN_MS = 60_000;

/**
 * The Google sign-in of this device. A browser app gets access for about one hour
 * and cannot renew it silently, so the state falls back to "expired" and the user
 * reconnects with one tap. The token is remembered until its end time, so a reload
 * of the page inside that hour needs no tap.
 */
export class GoogleAuth {
  account: Account | null = null;
  /** A message for the user about the last failure, or null. */
  problem: string | null = null;
  private granted: { token: string; until: number } | null = null;
  private connecting: Promise<void> | null = null;

  constructor(
    private readonly deps: AuthDeps,
    private readonly changed: () => void = () => {},
  ) {
    try {
      const saved = JSON.parse(deps.recall() ?? 'null');
      if (saved && typeof saved.email === 'string') {
        this.account = { name: String(saved.name ?? ''), email: saved.email };
        if (typeof saved.picture === 'string') this.account.picture = saved.picture;
        if (typeof saved.token === 'string' && typeof saved.until === 'number') this.granted = { token: saved.token, until: saved.until };
      }
    } catch {
      // Start signed out.
    }
  }

  get state(): AuthState {
    if (this.connecting) return 'connecting';
    if (this.token() !== null) return 'connected';
    return this.account ? 'expired' : 'signedOut';
  }

  /** The access token, or null when the app has no access now. */
  token(): string | null {
    return this.granted && this.deps.now() < this.granted.until ? this.granted.token : null;
  }

  /** Signs in, or reconnects the known account. Call it from a tap, because it opens a window. */
  connect(): Promise<void> {
    this.connecting ??= this.run().finally(() => {
      this.connecting = null;
      this.changed();
    });
    this.changed();
    return this.connecting;
  }

  /** Takes the answer that came back with the page from Google's sign-in page (see redirect.ts). */
  finish(result: Granted | Error): Promise<void> {
    this.connecting ??= this.take(result).finally(() => {
      this.connecting = null;
      this.changed();
    });
    this.changed();
    return this.connecting;
  }

  private async take(result: Granted | Error): Promise<void> {
    this.problem = null;
    if (result instanceof Error) {
      this.problem = result.message;
      return;
    }
    await this.use(result);
  }

  private async run(): Promise<void> {
    this.problem = null;
    let granted: Granted;
    try {
      granted = await this.deps.requestToken(this.account?.email ?? null);
    } catch (err) {
      if (!(err instanceof PopupClosed)) this.problem = message(err);
      return;
    }
    await this.use(granted);
  }

  private async use(granted: Granted): Promise<void> {
    this.granted = { token: granted.token, until: this.deps.now() + granted.expiresInSec * 1000 - MARGIN_MS };
    try {
      this.account = await this.deps.fetchAccount(granted.token);
      this.deps.remember(JSON.stringify({ ...this.account, ...this.granted }));
    } catch (err) {
      this.problem = message(err);
    }
  }

  /** Google refused the token before its end time. */
  expire(): void {
    this.granted = null;
    if (this.account) this.deps.remember(JSON.stringify(this.account));
    this.changed();
  }

  signOut(): void {
    if (this.granted) this.deps.revoke(this.granted.token);
    this.granted = null;
    this.account = null;
    this.problem = null;
    this.deps.remember(null);
    this.changed();
  }
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
