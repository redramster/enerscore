import { useCallback, useRef, useState } from 'react';
import { useApp } from './context';
import { Icons } from './icons';
import { useDismiss } from './useDismiss';

const PEN_LABELS = ['Thin', 'Medium', 'Thick'];
const ERASER_LABELS = ['Small', 'Medium', 'Large'];

type Menu = { tool: 'pen' | 'eraser'; left: number; bottom: number };

/** The bar at the bottom of the score screen: undo / redo and the tools, near the hand that writes. */
export function Tools() {
  const [view, app] = useApp();
  const has = view.scoreName !== null;
  // The size menus open above the pen and eraser buttons, outside the bar.
  const [menu, setMenu] = useState<Menu | null>(null);
  const close = useCallback(() => setMenu(null), []);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const eraserRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const inside = useRef([buttonRef, eraserRef, menuRef]).current;
  useDismiss(menu !== null, close, inside);
  const toggle = (tool: Menu['tool'], button: HTMLButtonElement) => {
    const r = button.getBoundingClientRect();
    setMenu(open => (open?.tool === tool ? null : { tool, left: r.left, bottom: window.innerHeight - r.top + 6 }));
  };
  const sizes =
    menu?.tool === 'eraser'
      ? { labels: ERASER_LABELS, icons: Icons.erasers, current: view.toolKind === 'eraser' ? view.eraserIndex : -1, pick: (i: number) => app.setEraser(i) }
      : { labels: PEN_LABELS, icons: Icons.pens, current: view.toolKind === 'pen' ? view.penIndex : -1, pick: (i: number) => app.setPen(i) };

  return (
    <>
      <div id="bottombar">
        <button className="tb" title="Undo" aria-label="Undo" disabled={!view.canUndo} onClick={() => app.undo()}>
          {Icons.undo}
        </button>
        <button className="tb" title="Redo" aria-label="Redo" disabled={!view.canRedo} onClick={() => app.redo()}>
          {Icons.redo}
        </button>
        <span className="sep" />
        <button
          ref={buttonRef}
          className={`tb${view.toolKind === 'pen' ? ' active' : ''}`}
          title="Pen"
          aria-label="Pen"
          aria-haspopup="menu"
          aria-expanded={menu?.tool === 'pen'}
          disabled={!has}
          onClick={() => {
            app.setPen(view.penIndex);
            toggle('pen', buttonRef.current!);
          }}
        >
          {Icons.notes}
        </button>
        <button className={`tb chordBtn${view.toolKind === 'chord' ? ' active' : ''}`} title="Chords" aria-label="Chords" disabled={!has} onClick={() => app.setChordTool()}>
          C<sup>7</sup>
        </button>
        <button
          ref={eraserRef}
          className={`tb${view.toolKind === 'eraser' ? ' active' : ''}`}
          title="Eraser"
          aria-label="Eraser"
          aria-haspopup="menu"
          aria-expanded={menu?.tool === 'eraser'}
          disabled={!has}
          onClick={() => {
            app.setEraser();
            toggle('eraser', eraserRef.current!);
          }}
        >
          {Icons.eraser}
        </button>
      </div>
      {menu && (
        <div className="popover penMenu" ref={menuRef} role="menu" aria-label={menu.tool === 'eraser' ? 'Eraser size' : 'Pen width'} style={{ left: menu.left, bottom: menu.bottom }}>
          {sizes.labels.map((label, i) => (
            <button
              key={label}
              role="menuitemradio"
              aria-checked={sizes.current === i}
              className={sizes.current === i ? 'on' : undefined}
              onClick={() => {
                sizes.pick(i);
                close();
              }}
            >
              {sizes.icons[i]}
              {label}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
