import { useCallback, useRef, useState } from 'react';
import { useApp } from './context';
import { Icons } from './icons';
import { useDismiss } from './useDismiss';

const PEN_LABELS = ['Pen, thin', 'Pen, medium', 'Pen, thick'];

export function Toolbar() {
  const [view, app] = useApp();
  const has = view.scoreName !== null;
  const [menuOpen, setMenuOpen] = useState(false);
  const close = useCallback(() => setMenuOpen(false), []);
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const inside = useRef([menuRef, buttonRef]).current;
  useDismiss(menuOpen, close, inside);

  const item = (label: string, action: () => void, hint?: string) => (
    <button
      disabled={!has}
      onClick={() => {
        close();
        action();
      }}
    >
      {label}
      {hint && <span className="hint">{hint}</span>}
    </button>
  );

  return (
    <>
      <div id="toolbar">
        <button ref={buttonRef} className="tb" id="menuBtn" title="Score menu" aria-label="Score menu" onClick={() => setMenuOpen(o => !o)}>
          {Icons.menu}
          <span id="scoreName">{view.scoreName ?? 'Enerscore'}</span>
        </button>
        <span className="sep" />
        {PEN_LABELS.map((label, i) => (
          <button
            key={label}
            className={`tb${view.toolKind === 'pen' && view.penIndex === i ? ' active' : ''}`}
            title={label}
            aria-label={label}
            disabled={!has}
            onClick={() => app.setPen(i)}
          >
            {Icons.pens[i]}
          </button>
        ))}
        <button className={`tb${view.toolKind === 'eraser' ? ' active' : ''}`} title="Eraser" aria-label="Eraser" disabled={!has} onClick={() => app.setEraser()}>
          {Icons.eraser}
        </button>
        <span className="sep" />
        <button className="tb" title="Undo" aria-label="Undo" disabled={!view.canUndo} onClick={() => app.undo()}>
          {Icons.undo}
        </button>
        <button className="tb" title="Redo" aria-label="Redo" disabled={!view.canRedo} onClick={() => app.redo()}>
          {Icons.redo}
        </button>
        <span className="grow" />
        <button className="tb" title="Previous page" aria-label="Previous page" disabled={!has || view.pageIndex === 0} onClick={() => app.showPage(view.pageIndex - 1)}>
          {Icons.prev}
        </button>
        <span id="pageInfo">{has ? `${view.pageIndex + 1} / ${view.pageCount}` : ''}</span>
        <button className="tb" title="Next page" aria-label="Next page" disabled={!has || view.pageIndex >= view.pageCount - 1} onClick={() => app.showPage(view.pageIndex + 1)}>
          {Icons.next}
        </button>
        <button className="tb" title="Add page" aria-label="Add page" disabled={!has} onClick={() => app.addPage()}>
          {Icons.addPage}
        </button>
        <span className="sep" />
        <button className="tb" id="zoomBtn" title="Page size on screen" aria-label="Page size on screen" disabled={!has} onClick={() => app.nextPreset()}>
          {view.zoomLabel}
        </button>
      </div>
      {menuOpen && (
        <div id="menu" className="open popover" ref={menuRef}>
          <button onClick={() => (close(), void app.showLibrary())}>All scores</button>
          {item('Rename…', () => app.showRename(null))}
          {item('Export score file', () => void app.exportOpenScore(), '.score.json')}
          {item('PDF…', () => app.showPdfDialog())}
        </div>
      )}
    </>
  );
}
