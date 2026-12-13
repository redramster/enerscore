import { useEffect } from 'react';
import type { AppController } from '../app/controller';
import { AppContext, useApp } from './context';
import { ChordVariationsDialog, NewScoreDialog, PdfDialog, QrDialog, RemovePageDialog, RenameDialog, RowDialog } from './dialogs';
import { Library } from './Library';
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
      <div id="app">
        <Toolbar />
        {/* The Stage class owns these elements: their size, position and drawing. */}
        <div id="stage">
          <div id="page">
            <canvas id="staff" />
            <canvas id="ink" className={view.toolKind === 'eraser' ? 'erasing' : undefined} />
            <div id="eraserCursor" />
          </div>
        </div>
        <Tools />
        <Library />
      </div>
      <Dialogs />
    </>
  );
}

function Dialogs() {
  const [view, app] = useApp();
  const dialog = view.dialog;
  const close = () => app.closeDialog();
  switch (dialog?.kind) {
    case 'new':
      return <NewScoreDialog onCreate={(name, arrangement, bars) => app.createScore(name, arrangement, bars)} onCancel={close} />;
    case 'rename':
      return <RenameDialog initial={dialog.entry ? dialog.entry.name : (view.scoreName ?? '')} onRename={name => app.rename(name)} onCancel={close} />;
    case 'row':
      return <RowDialog entry={dialog.entry} onAction={action => void app.rowAction(action, dialog.entry)} onCancel={close} />;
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
          onAccidental={a => app.setChordAccidental(a)}
          onPick={suffix => app.setChordVariation(suffix)}
          onCancel={close}
        />
      );
    case 'removePage':
      return <RemovePageDialog page={view.pageIndex + 1} onRemove={() => app.removePage()} onCancel={close} />;
    default:
      return null;
  }
}
