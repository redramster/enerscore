import { useCallback, useRef, useState } from 'react';
import { useApp } from './context';
import { Icons } from './icons';
import { useDismiss } from './useDismiss';

const PEN_LABELS = ['Thin', 'Medium', 'Thick'];

export function Toolbar() {
  const [view, app] = useApp();
  const has = view.scoreName !== null;
  // The toolbar scrolls sideways on a narrow screen, which would clip a menu inside it,
  // so the menu is outside the toolbar, placed under the button.
  const [penMenu, setPenMenu] = useState<{ left: number; top: number } | null>(null);
  const close = useCallback(() => setPenMenu(null), []);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const inside = useRef([buttonRef, menuRef]).current;
  useDismiss(penMenu !== null, close, inside);

  return (
    <>
      <div id="toolbar">
        <button className="tb" id="backBtn" title="All scores" aria-label="All scores" onClick={() => void app.showLibrary()}>
          {Icons.prev}
        </button>
        <span id="scoreName">{view.scoreName ?? 'Enerscore'}</span>
        <span className="sep" />
        <button
          ref={buttonRef}
          className={`tb${view.toolKind === 'pen' ? ' active' : ''}`}
          title="Pen"
          aria-label="Pen"
          aria-haspopup="menu"
          aria-expanded={penMenu !== null}
          disabled={!has}
          onClick={() => {
            app.setPen(view.penIndex);
            const r = buttonRef.current!.getBoundingClientRect();
            setPenMenu(open => (open ? null : { left: r.left, top: r.bottom + 6 }));
          }}
        >
          {Icons.pens[view.penIndex]}
        </button>
        <button className={`tb${view.toolKind === 'eraser' ? ' active' : ''}`} title="Eraser" aria-label="Eraser" disabled={!has} onClick={() => app.setEraser()}>
          {Icons.eraser}
        </button>
        <button className={`tb chordBtn${view.toolKind === 'chord' ? ' active' : ''}`} title="Chords" aria-label="Chords" disabled={!has} onClick={() => app.setChordTool()}>
          C<sup>7</sup>
        </button>
        <span className="sep" />
        <button className="tb" title="Undo" aria-label="Undo" disabled={!view.canUndo} onClick={() => app.undo()}>
          {Icons.undo}
        </button>
        <button className="tb" title="Redo" aria-label="Redo" disabled={!view.canRedo} onClick={() => app.redo()}>
          {Icons.redo}
        </button>
        <span className="grow" />
        <button className="tb" id="zoomBtn" title="Zoom" aria-label="Zoom" disabled={!has} onClick={() => app.nextZoom()}>
          {view.zoomLabel}
        </button>
        <button className="tb" title="Add page" aria-label="Add page" disabled={!has} onClick={() => app.addPage()}>
          {Icons.addPage}
        </button>
        <button className="tb" title="Remove page" aria-label="Remove page" disabled={!has || view.pageCount < 2} onClick={() => app.askRemovePage()}>
          {Icons.removePage}
        </button>
        <span className="sep" />
        <button className="tb" title="Previous page" aria-label="Previous page" disabled={!has || view.pageIndex === 0} onClick={() => app.showPage(view.pageIndex - 1)}>
          {Icons.prev}
        </button>
        <span id="pageInfo">{has ? `${view.pageIndex + 1} / ${view.pageCount}` : ''}</span>
        <button className="tb" title="Next page" aria-label="Next page" disabled={!has || view.pageIndex >= view.pageCount - 1} onClick={() => app.showPage(view.pageIndex + 1)}>
          {Icons.next}
        </button>
      </div>
      {penMenu && (
        <div className="popover penMenu" ref={menuRef} role="menu" style={penMenu}>
          {PEN_LABELS.map((label, i) => (
            <button
              key={label}
              role="menuitemradio"
              aria-checked={view.penIndex === i}
              className={view.penIndex === i ? 'on' : undefined}
              onClick={() => {
                app.setPen(i);
                close();
              }}
            >
              {Icons.pens[i]}
              {label}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
