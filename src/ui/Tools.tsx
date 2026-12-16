import { type PointerEvent as ReactPointerEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from './context';
import { Icons } from './icons';
import { keepOnScreen, loadToolsPlace, type Point, saveToolsPlace } from './floating';
import { useDismiss } from './useDismiss';

const LINE_LABELS = ['Thin', 'Medium', 'Thick'];
const ERASER_LABELS = ['Small', 'Medium', 'Large'];

type Menu = { tool: 'line' | 'eraser'; left: number; top?: number; bottom?: number };

/** The size menu opens below the button when the bar is this close to the top of the screen. */
const MENU_ROOM = 220;

/**
 * The floating tool bar of the score screen: undo / redo and the tools. It starts at the
 * bottom, near the hand that writes, and its grip drags it anywhere; the place is remembered.
 */
export function Tools() {
  const [view, app] = useApp();
  const has = view.scoreName !== null;
  // The size menus open above the line and eraser buttons, outside the bar.
  const [menu, setMenu] = useState<Menu | null>(null);
  const close = useCallback(() => setMenu(null), []);
  const lineRef = useRef<HTMLButtonElement>(null);
  const eraserRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const inside = useRef([lineRef, eraserRef, menuRef]).current;
  useDismiss(menu !== null, close, inside);
  const toggle = (tool: Menu['tool'], button: HTMLButtonElement) => {
    const r = button.getBoundingClientRect();
    const place = r.top < MENU_ROOM ? { top: r.bottom + 6 } : { bottom: window.innerHeight - r.top + 6 };
    setMenu(open => (open?.tool === tool ? null : { tool, left: r.left, ...place }));
  };

  // Where the user dragged the bar; null keeps it centred at the bottom.
  const barRef = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<Point | null>(loadToolsPlace);
  const onScreen = useCallback((at: Point) => {
    const bar = barRef.current;
    return bar ? keepOnScreen(at, { w: bar.offsetWidth, h: bar.offsetHeight }, { w: window.innerWidth, h: window.innerHeight }) : at;
  }, []);
  // A turned iPad or a smaller window must not leave the bar off screen.
  useEffect(() => {
    const fit = () => setPlace(p => (p ? onScreen(p) : p));
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [onScreen]);
  const startDrag = (e: ReactPointerEvent<HTMLSpanElement>) => {
    const bar = barRef.current;
    if (!bar) return;
    e.preventDefault();
    close();
    const grip = e.currentTarget;
    try {
      grip.setPointerCapture(e.pointerId);   // the moves keep coming to the grip when the finger leaves it
    } catch {
      // A pointer the browser no longer tracks: the drag still works while the finger stays on the grip.
    }
    const r = bar.getBoundingClientRect();
    const dx = e.clientX - r.left;
    const dy = e.clientY - r.top;
    let last: Point = { x: r.left, y: r.top };
    const move = (ev: PointerEvent) => {
      last = onScreen({ x: ev.clientX - dx, y: ev.clientY - dy });
      setPlace(last);
    };
    const end = () => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', end);
      grip.removeEventListener('pointercancel', end);
      saveToolsPlace(last);
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);
  };
  const sizes =
    menu?.tool === 'eraser'
      ? { labels: ERASER_LABELS, icons: Icons.erasers, current: view.toolKind === 'eraser' ? view.eraserIndex : -1, pick: (i: number) => app.setEraser(i) }
      : { labels: LINE_LABELS, icons: Icons.pens, current: view.toolKind === 'line' ? view.penIndex : -1, pick: (i: number) => app.setLineTool(i) };

  return (
    <>
      <div id="bottombar" ref={barRef} style={place ? { left: place.x, top: place.y, bottom: 'auto', transform: 'none' } : undefined}>
        <span className="toolsGrip" title="Drag to move the tools" aria-hidden="true" onPointerDown={startDrag}>
          {Icons.grip}
        </span>
        <button className="tb" title="Undo" aria-label="Undo" disabled={!view.canUndo} onClick={() => app.undo()}>
          {Icons.undo}
        </button>
        <button className="tb" title="Redo" aria-label="Redo" disabled={!view.canRedo} onClick={() => app.redo()}>
          {Icons.redo}
        </button>
        <span className="sep" />
        <button className={`tb${view.toolKind === 'pen' ? ' active' : ''}`} title="Notes" aria-label="Pen" disabled={!has} onClick={() => app.setPen()}>
          {Icons.notes}
        </button>
        <button className={`tb chordBtn${view.toolKind === 'chord' ? ' active' : ''}`} title="Chords" aria-label="Chords" disabled={!has} onClick={() => app.setChordTool()}>
          C<sup>7</sup>
        </button>
        <button className={`tb${view.toolKind === 'text' ? ' active' : ''}`} title="Text" aria-label="Text" disabled={!has} onClick={() => app.setTextTool()}>
          {Icons.text}
        </button>
        <button
          ref={lineRef}
          className={`tb${view.toolKind === 'line' ? ' active' : ''}`}
          title="Free line"
          aria-label="Free line"
          aria-haspopup="menu"
          aria-expanded={menu?.tool === 'line'}
          disabled={!has}
          onClick={() => {
            app.setLineTool();
            toggle('line', lineRef.current!);
          }}
        >
          {Icons.pens[view.penIndex]}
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
        <div className="popover penMenu" ref={menuRef} role="menu" aria-label={menu.tool === 'eraser' ? 'Eraser size' : 'Line width'} style={{ left: menu.left, top: menu.top, bottom: menu.bottom }}>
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
