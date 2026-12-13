import { useCallback, useRef, useState } from 'react';
import { useApp } from './context';
import { Icons } from './icons';
import { useDismiss } from './useDismiss';

const PEN_LABELS = ['Thin', 'Medium', 'Thick'];

/** The bar at the bottom of the score screen: the tools and undo / redo, near the hand that writes. */
export function Tools() {
  const [view, app] = useApp();
  const has = view.scoreName !== null;
  // The menu opens above the pen button, outside the bar.
  const [penMenu, setPenMenu] = useState<{ left: number; bottom: number } | null>(null);
  const close = useCallback(() => setPenMenu(null), []);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const inside = useRef([buttonRef, menuRef]).current;
  useDismiss(penMenu !== null, close, inside);

  return (
    <>
      <div id="bottombar">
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
            setPenMenu(open => (open ? null : { left: r.left, bottom: window.innerHeight - r.top + 6 }));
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
