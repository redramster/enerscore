import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppView } from '../app/controller';
import type { SyncView } from '../app/syncRunner';
import type { Account } from '../google/auth';
import { Icons } from './icons';
import { initial, syncText } from './labels';
import { useDismiss } from './useDismiss';

function Avatar({ account, large = false }: { account: Account; large?: boolean }) {
  const [broken, setBroken] = useState(false);
  const className = `avatar${large ? ' large' : ''}`;
  if (account.picture && !broken) {
    return (
      <span className={className}>
        {/* Google serves account photos only without a referrer from other sites. */}
        <img src={account.picture} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
      </span>
    );
  }
  return <span className={className}>{initial(account.name, account.email)}</span>;
}

export type AccountProps = {
  auth: AppView['auth'];
  sync: SyncView;
  onConnect(): void;
  onSync(): void;
  onQr(): void;
  onSignOut(): void;
};

/**
 * The account button at the top right. Signed out or with ended access, a tap goes
 * straight to Google. Signed in, a tap opens the menu with sync, the QR code and sign-out.
 */
export function AccountButton({ auth, sync, onConnect, onSync, onQr, onSignOut }: AccountProps) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const inside = useRef([buttonRef, menuRef]).current;
  const { state, account } = auth;
  const menuOpen = open && state === 'connected';
  useDismiss(menuOpen, close, inside);
  useEffect(() => {
    if (state !== 'connected') setOpen(false);
  }, [state]);

  const label = {
    signedOut: 'Sign in with Google',
    connecting: 'Signing in with Google',
    connected: `Google account ${account?.email ?? ''}`.trim(),
    expired: 'Reconnect to Google',
  }[state];
  const badge = state === 'expired' ? 'warn' : state === 'connected' && !sync.busy && sync.failure ? 'problem' : null;
  const line = syncText(sync);

  const tap = () => {
    if (state === 'connected') setOpen(o => !o);
    else if (state !== 'connecting') onConnect();
  };

  return (
    <div className="accountWrap">
      <button
        ref={buttonRef}
        type="button"
        className={`avatarBtn ${state}${sync.busy && state === 'connected' ? ' busy' : ''}`}
        title={label}
        aria-label={label}
        aria-haspopup={state === 'connected' ? 'menu' : undefined}
        aria-expanded={state === 'connected' ? menuOpen : undefined}
        disabled={state === 'connecting'}
        onClick={tap}
      >
        {account && state !== 'signedOut' ? <Avatar account={account} /> : <span className="avatar empty">{Icons.person}</span>}
        {badge && <span className={`badge ${badge}`} />}
      </button>
      {menuOpen && account && (
        <div className="popover accountMenu" ref={menuRef} role="menu">
          <div className="who">
            <Avatar account={account} large />
            <div className="whoText">
              <b>{account.name || account.email}</b>
              {account.name && <span>{account.email}</span>}
            </div>
          </div>
          <p className={`syncLine ${line.tone}`} role="status">{line.text}</p>
          <button type="button" role="menuitem" disabled={sync.busy} onClick={onSync}>
            {Icons.sync} Sync now
          </button>
          <button type="button" role="menuitem" onClick={() => (close(), onQr())}>
            {Icons.qr} Open on iPad
          </button>
          <hr />
          <button type="button" role="menuitem" onClick={() => (close(), onSignOut())}>
            {Icons.signOut} Sign out
          </button>
        </div>
      )}
    </div>
  );
}
