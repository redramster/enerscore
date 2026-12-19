import { useEffect, useRef } from 'react';
import type { AppController } from '../app/controller';
import { AppContext, useApp } from './context';
import {
  AddScoresDialog, ChordVariationsDialog, LineOptionsDialog, NewScoreDialog, PdfDialog, PlaylistMenuDialog, QrDialog, RemovePageDialog, RenameDialog, RowDialog, ScorePlaylistsDialog, TransposeDialog,
} from './dialogs';
import { Library } from './Library';
import { PAGE_H, PAGE_W } from '../model';
import { Icons } from './icons';
import { Toolbar } from './Toolbar';
import { Tools } from './Tools';

export function App({ app }: { app: AppController }) {
  return (
    <AppContext.Provider value={app}>
      <Shell />
    </AppContext.Provider>
  );
}

function Shell() {
  const [view, app] = useApp();
  // The canvas code needs the page elements, so it starts after the first render.
  useEffect(() => app.mount(), [app]);

  return (
    <>
      <div id="app" className={view.fullScreen ? 'full' : undefined}>
        {!view.fullScreen && <Toolbar />}
        {/* The Stage class owns these elements: their size, position and drawing. */}
        <div id="stage">
          <div id="page">
            <canvas id="staff" />
            <canvas id="ink" className={view.toolKind === 'eraser' ? 'erasing' : undefined} />
            <div id="eraserCursor" />
            <div id="dragIcon" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M12 2v20M2 12h20M12 2l-3 3M12 2l3 3M12 22l-3-3M12 22l3-3M2 12l3-3M2 12l3 3M22 12l-3-3M22 12l-3 3" />
              </svg>
            </div>
            {view.lineButtons.map(b => (
              <LineButton key={b.line} line={b.line} x={b.x} y={b.y} onOpen={() => app.openLineOptions(b.line)} />
            ))}
          </div>
        </div>
        {!view.fullScreen && <Tools />}
        {view.notice && (
          <div className="toast" role="status">
            {view.notice}
          </div>
        )}
        {view.fullScreen && (
          <>
            {view.playlistNav && <PlaylistNav />}
            <button type="button" className="exitFull" title="Leave full screen" aria-label="Leave full screen" onClick={() => app.exitFullScreen()}>
              {Icons.collapse}
            </button>
            {/* With the playlist controller, the page number is in it, between back and forward. */}
            {!view.playlistNav && (
              <div className="fullPage" aria-live="polite">
                {view.pageIndex + 1} / {view.pageCount}
              </div>
            )}
          </>
        )}
        <Library />
      </div>
      <Dialogs />
    </>
  );
}

/** In full screen, for a score from a playlist: turn the page, or go to the previous or next piece. */
function PlaylistNav() {
  const [view, app] = useApp();
  const nav = view.playlistNav!;
  return (
    <div className="fullNav" role="toolbar" aria-label="Playlist">
      <button type="button" aria-label="Previous piece" title={nav.prev ? `Previous piece: ${nav.prev}` : 'This is the first piece'} disabled={!nav.prev} onClick={() => void app.openPiece('prev')}>
        {Icons.prevPiece}
      </button>
      <button type="button" aria-label="Back" title="Back" onClick={() => app.turn('prev')}>
        {Icons.prev}
      </button>
      <span className="fullNavPage" aria-live="polite">
        {view.pageIndex + 1} / {view.pageCount}
      </span>
      <button type="button" aria-label="Forward" title="Forward" onClick={() => app.turn('next')}>
        {Icons.next}
      </button>
      <button type="button" aria-label="Next piece" title={nav.next ? `Next piece: ${nav.next}` : 'This is the last piece'} disabled={!nav.next} onClick={() => void app.openPiece('next')}>
        {Icons.nextPiece}
      </button>
    </div>
  );
}

function Dialogs() {
  const [view, app] = useApp();
  const dialog = view.dialog;
  const close = () => app.closeDialog();
  switch (dialog?.kind) {
    case 'new':
      return <NewScoreDialog onCreate={(name, arrangement, bars, key) => app.createScore(name, arrangement, bars, key)} onCancel={close} />;
    case 'rename':
      return <RenameDialog initial={dialog.entry ? dialog.entry.name : (view.scoreName ?? '')} onRename={name => app.rename(name)} onCancel={close} />;
    case 'row':
      return <RowDialog entry={dialog.entry} playlist={dialog.playlist?.name} drive={view.auth.state !== 'signedOut'} onAction={action => void app.rowAction(action, dialog.entry)} onCancel={close} />;
    case 'playlistName':
      return (
        <RenameDialog
          initial={dialog.playlist?.name ?? ''}
          title={dialog.playlist ? 'Rename playlist' : 'New playlist'}
          action={dialog.playlist ? 'Rename' : 'Create'}
          onRename={name => void app.namePlaylist(name)}
          onCancel={close}
        />
      );
    case 'playlistMenu':
      return (
        <PlaylistMenuDialog
          name={dialog.playlist.name}
          onAddScores={() => app.openDialog({ kind: 'addScores', playlist: dialog.playlist })}
          onRename={() => app.openDialog({ kind: 'playlistName', playlist: dialog.playlist })}
          onDelete={() => void app.deletePlaylist(dialog.playlist)}
          onCancel={close}
        />
      );
    case 'addScores':
      return <AddScoresDialog playlist={dialog.playlist} entries={view.entries} onAdd={ids => void app.addToPlaylist(dialog.playlist.id, ids)} onCancel={close} />;
    case 'scorePlaylists':
      return (
        <ScorePlaylistsDialog
          name={dialog.entry.name}
          playlists={view.playlists}
          scoreId={dialog.entry.id}
          onToggle={(listId, member) => void app.setInPlaylist(listId, dialog.entry.id, member)}
          onNew={() => app.openDialog({ kind: 'playlistName', playlist: null, scoreId: dialog.entry.id })}
          onClose={close}
        />
      );
    case 'pdf':
      return <PdfDialog onPaper={paper => void app.exportPdf(paper)} onCancel={close} />;
    case 'qr':
      return <QrDialog onClose={close} />;
    case 'chordVariations':
      return (
        <ChordVariationsDialog
          root={dialog.chord.root}
          accidental={dialog.chord.accidental ?? ''}
          current={dialog.chord.suffix}
          bass={dialog.chord.bass}
          onRoot={r => app.setChordRoot(r)}
          onAccidental={a => app.setChordAccidental(a)}
          onBass={b => app.setChordBass(b)}
          onPick={suffix => app.setChordVariation(suffix)}
          onOk={() => app.confirmChordMenu()}
          onCancel={() => app.cancelChordMenu()}
        />
      );
    case 'lineOptions':
      return <LineOptionsDialog line={dialog.line} options={dialog.options} defaultBars={dialog.defaultBars} onSave={o => app.saveLineOptions(o)} onCancel={close} />;
    case 'transpose':
      return <TransposeDialog currentKey={dialog.key} handDrawn={dialog.handDrawn} onTranspose={iv => app.transpose(iv)} onCancel={close} />;
    case 'removePage':
      return <RemovePageDialog page={view.pageIndex + 1} onRemove={() => app.removePage()} onCancel={close} />;
    default:
      return null;
  }
}

/**
 * A line's options button. It opens on the lift of the finger, pen or mouse: iPad Safari
 * can take a Pencil tap on a small button for a hover only and send no click. The touch
 * does not make a click either, so the click cannot land in the dialog that opens.
 * A click from the keyboard still opens it.
 */
function LineButton({ line, x, y, onOpen }: { line: number; x: number; y: number; onOpen(): void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = ref.current!;
    // React listens to touchstart as passive, so it cannot stop the click.
    const noClick = (e: TouchEvent) => e.preventDefault();
    el.addEventListener('touchstart', noClick, { passive: false });
    return () => el.removeEventListener('touchstart', noClick);
  }, []);
  return (
    <button
      ref={ref}
      type="button"
      className="lineBtn"
      data-no-ink
      title={`Line ${line + 1} options`}
      aria-label={`Line ${line + 1} options`}
      style={{ left: `${(x / PAGE_W) * 100}%`, top: `${(y / PAGE_H) * 100}%` }}
      onPointerUp={e => e.button === 0 && onOpen()}
      onClick={e => e.detail === 0 && onOpen()}
    >
      {Icons.more}
    </button>
  );
}
