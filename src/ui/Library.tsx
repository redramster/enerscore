import { AccountButton } from './Account';
import { useApp } from './context';
import { rowDetails, rowNote, versionLabel } from './labels';
import { Logo } from './Logo';

/** The list of scores. It is the start screen and the file management screen. */
export function Library() {
  const [view, app] = useApp();
  const { auth, sync, entries } = view;
  const cloud = auth.account !== null;

  return (
    <div id="library" className={view.screen === 'library' ? 'open' : undefined}>
      <div className="libInner">
        <header className="libBar">
          <Logo />
          <AccountButton
            auth={auth}
            sync={sync}
            onConnect={() => app.connectGoogle()}
            onSync={() => app.syncNow()}
            onQr={() => app.openDialog({ kind: 'qr' })}
            onSignOut={() => app.signOut()}
          />
        </header>
        {auth.problem ? (
          <p className="notice problem">{auth.problem}</p>
        ) : auth.state === 'expired' ? (
          <p className="notice warn">The Google access has ended. Tap your account to reconnect and sync.</p>
        ) : null}

        <div className="libHead">
          <h1>Scores</h1>
          <button type="button" className="btn" onClick={() => void app.importFile()}>Import…</button>
          <button type="button" className="btn primary" onClick={() => app.openDialog({ kind: 'new' })}>New score</button>
        </div>

        {entries.length > 0 && (
          <div id="libList">
            {entries.map(entry => {
              const note = rowNote(entry, cloud);
              return (
                <div className="row" key={entry.id}>
                  <button type="button" className="rowMain" onClick={() => void app.openEntry(entry.id)}>
                    <span className="rowName">{entry.name}</span>
                    <span className="rowSub">{rowDetails(entry)}</span>
                  </button>
                  <span className={`rowState ${note.tone}`}>{note.text}</span>
                  <button
                    type="button"
                    className="tb rowMore"
                    aria-label={`More actions for ${entry.name}`}
                    onClick={() => app.openDialog({ kind: 'row', entry })}
                  >
                    ⋯
                  </button>
                </div>
              );
            })}
          </div>
        )}
        {view.screen === 'library' && entries.length === 0 && <p className="note">No scores yet. Start a new score, or import a score file.</p>}
        <p className="note">
          {cloud
            ? 'Every change saves itself and syncs to your Google Drive.'
            : 'Every change saves itself. Without Google sign-in the scores live in this browser on this device only, so export a score to keep a copy elsewhere.'}
        </p>
        <p className="version">Version {versionLabel(__VERSION__)}</p>
      </div>
    </div>
  );
}
