import { useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import type { Entry } from '../library';
import { matchesSearch, playlistItems, type Playlist } from '../playlists';
import { clamp } from '../util';
import { AccountButton } from './Account';
import { useApp } from './context';
import { rowDetails, rowNote, versionLabel } from './labels';
import { Logo } from './Logo';

/** The start screen: the scores, and the playlists of scores, on two tabs. */
export function Library() {
  const [view, app] = useApp();
  const { auth, sync } = view;
  const cloud = auth.account !== null;
  const open = view.libraryTab === 'playlists' ? view.playlists.find(p => p.id === view.openPlaylist) ?? null : null;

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

        <nav className="libNav" role="tablist" aria-label="Show">
          {(['scores', 'pdfs', 'playlists'] as const).map(tab => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={view.libraryTab === tab}
              className={view.libraryTab === tab ? 'on' : undefined}
              onClick={() => (tab === 'playlists' ? app.showPlaylist(null) : app.setLibraryTab(tab))}
            >
              {TAB_NAMES[tab]}
            </button>
          ))}
        </nav>

        {view.libraryTab === 'scores' ? (
          <Scores cloud={cloud} pdfs={false} />
        ) : view.libraryTab === 'pdfs' ? (
          <Scores cloud={cloud} pdfs />
        ) : open ? (
          <PlaylistView list={open} cloud={cloud} />
        ) : (
          <Playlists />
        )}

        <p className="note">
          {cloud
            ? 'Every change saves itself and syncs to your Google Drive. Playlists stay on this device.'
            : 'Every change saves itself. Without Google sign-in the scores live in this browser on this device only, so export a score to keep a copy elsewhere.'}
        </p>
        <p className="version">Version {versionLabel(__VERSION__)}</p>
      </div>
    </div>
  );
}

function ScoreRow({ entry, cloud, onMore, handle }: { entry: Entry; cloud: boolean; onMore(): void; handle?: ReactNode }) {
  const [, app] = useApp();
  const note = rowNote(entry, cloud);
  return (
    <>
      {handle}
      <button type="button" className="rowMain" onClick={() => void app.openEntry(entry.id)}>
        <span className="rowName">{entry.name}</span>
        <span className="rowSub">{rowDetails(entry)}</span>
      </button>
      <span className={`rowState ${note.tone}`}>{note.text}</span>
      <button type="button" className="tb rowMore" aria-label={`More actions for ${entry.name}`} onClick={onMore}>
        ⋯
      </button>
    </>
  );
}

function SearchBox({ value, onChange, placeholder = 'Search scores' }: { value: string; onChange(v: string): void; placeholder?: string }) {
  return (
    <input
      type="search"
      className="libSearch"
      placeholder={placeholder}
      aria-label={placeholder}
      enterKeyHint="search"
      value={value}
      onChange={e => onChange(e.target.value)}
    />
  );
}

const TAB_NAMES = { scores: 'Scores', pdfs: 'PDFs', playlists: 'Playlists' } as const;

/** The Scores tab, or with `pdfs` the PDFs tab: the same list, of one kind. */
function Scores({ cloud, pdfs }: { cloud: boolean; pdfs: boolean }) {
  const [view, app] = useApp();
  const [search, setSearch] = useState('');
  const all = view.entries.filter(e => (e.file !== null) === pdfs);
  const shown = all.filter(e => matchesSearch(e.name, search));
  return (
    <>
      <div className="libTools">
        {all.length > 0 ? <SearchBox value={search} onChange={setSearch} placeholder={pdfs ? 'Search PDFs' : 'Search scores'} /> : <span className="spacer" />}
        {pdfs ? (
          <button type="button" className="btn primary" onClick={() => void app.importPdf()}>Import PDF…</button>
        ) : (
          <>
            <button type="button" className="btn" onClick={() => void app.importFile()}>Import…</button>
            <button type="button" className="btn primary" onClick={() => app.openDialog({ kind: 'new' })}>New score</button>
          </>
        )}
      </div>
      {shown.length > 0 && (
        <div id="libList">
          {shown.map(entry => (
            <div className="row" key={entry.id}>
              <ScoreRow entry={entry} cloud={cloud} onMore={() => app.openDialog({ kind: 'row', entry })} />
            </div>
          ))}
        </div>
      )}
      {view.screen === 'library' && all.length === 0 && (
        <p className="note">
          {pdfs
            ? 'No PDFs yet. Import a PDF score (up to 5 MB) to read it full screen, write on it and add it to playlists.'
            : 'No scores yet. Start a new score, or import a score file.'}
        </p>
      )}
      {all.length > 0 && shown.length === 0 && <p className="note">No {pdfs ? 'PDF' : 'score'} name has “{search.trim()}” in it.</p>}
    </>
  );
}

function Playlists() {
  const [view, app] = useApp();
  return (
    <>
      <div className="libTools">
        <span className="spacer" />
        <button type="button" className="btn primary" onClick={() => app.openDialog({ kind: 'playlistName', playlist: null })}>New playlist</button>
      </div>
      {view.playlists.length > 0 ? (
        <div id="libList">
          {view.playlists.map(list => {
            const count = playlistItems(list, view.entries).length;
            return (
              <div className="row" key={list.id}>
                <button type="button" className="rowMain" onClick={() => app.showPlaylist(list.id)}>
                  <span className="rowName">{list.name}</span>
                  <span className="rowSub">{count === 1 ? '1 score' : `${count} scores`}</span>
                </button>
                <button type="button" className="tb rowMore" aria-label={`More actions for ${list.name}`} onClick={() => app.openDialog({ kind: 'playlistMenu', playlist: list })}>
                  ⋯
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="note">
          No playlists yet. Make one here, or add a score to one from its ⋯ menu on the Scores tab. An iReal Pro file with several songs becomes a playlist when you import it.
        </p>
      )}
    </>
  );
}

/** A dragged row: where it started, how far the pen moved, and the height of a row. */
type Drag = { from: number; y0: number; dy: number; h: number };

function PlaylistView({ list, cloud }: { list: Playlist; cloud: boolean }) {
  const [view, app] = useApp();
  const items = playlistItems(list, view.entries);
  const [search, setSearch] = useState('');
  const searching = search.trim() !== '';
  const [drag, setDrag] = useState<Drag | null>(null);
  const target = drag ? clamp(drag.from + Math.round(drag.dy / drag.h), 0, items.length - 1) : -1;

  const down = (e: ReactPointerEvent<HTMLButtonElement>, from: number) => {
    const row = e.currentTarget.closest('.row') as HTMLElement;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ from, y0: e.clientY, dy: 0, h: row.offsetHeight || 60 });
  };
  const move = (e: ReactPointerEvent) => setDrag(d => (d ? { ...d, dy: e.clientY - d.y0 } : d));
  const up = () => {
    if (drag && target !== drag.from) void app.movePlaylistItem(list.id, drag.from, target);
    setDrag(null);
  };
  /** While a row is dragged, the rows between its old and new place make room for it. */
  const offset = (k: number) => {
    if (!drag) return 0;
    if (k === drag.from) return drag.dy;
    if (drag.from < k && k <= target) return -drag.h;
    if (target <= k && k < drag.from) return drag.h;
    return 0;
  };

  return (
    <>
      <h2 className="listTitle">{list.name}</h2>
      <div className="libTools">
        {items.length > 0 ? <SearchBox value={search} onChange={setSearch} /> : <span className="spacer" />}
        <button type="button" className="tb rowMore" aria-label={`More actions for ${list.name}`} onClick={() => app.openDialog({ kind: 'playlistMenu', playlist: list })}>
          ⋯
        </button>
      </div>
      {items.length > 0 ? (
        <div id="libList" className={drag ? 'dragging' : undefined}>
          {items.map((entry, k) => (searching && !matchesSearch(entry.name, search) ? null : (
            <div className={drag?.from === k ? 'row lifted' : 'row'} key={entry.id} style={{ transform: `translateY(${offset(k)}px)` }}>
              <ScoreRow
                entry={entry}
                cloud={cloud}
                onMore={() => app.openDialog({ kind: 'row', entry, playlist: list })}
                handle={
                  // While a search hides some scores, the order cannot be changed.
                  !searching && <button
                    type="button"
                    className="tb dragHandle"
                    aria-label={`Move ${entry.name}`}
                    title="Drag to move"
                    onPointerDown={e => down(e, k)}
                    onPointerMove={move}
                    onPointerUp={up}
                    onPointerCancel={() => setDrag(null)}
                  >
                    ≡
                  </button>
                }
              />
            </div>
          )))}
        </div>
      ) : (
        <p className="note">This playlist is empty. Add scores with Add scores… in its ⋯ menu, or from a score's ⋯ menu on the Scores tab.</p>
      )}
      {searching && !items.some(e => matchesSearch(e.name, search)) && <p className="note">No score in this playlist has “{search.trim()}” in its name.</p>}
    </>
  );
}
