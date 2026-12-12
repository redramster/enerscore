/**
 * The rules that decide what each pointer does: draw, zoom, move the page, or nothing.
 * The rules have no DOM in them. The canvas controller feeds them pointer events and
 * carries out the effects that they return.
 *
 * - A pen, one finger or the mouse draws.
 * - Two fingers zoom. Three fingers move the page.
 * - Palm rejection: touch is ignored while a pen is down and for `palmMs` after it
 *   lifts. When the pen lands, a touch stroke or gesture in progress is dropped,
 *   because the touches are most likely the palm.
 */
export type PointerKind = 'pen' | 'touch' | 'mouse';

export type Effect =
  | 'startDraw'     // begin a stroke or an eraser drag with this pointer
  | 'commitDraw'    // the stroke or eraser drag is finished: keep it
  | 'cancelDraw'    // the stroke or eraser drag is dropped: leave no mark
  | 'startZoom'     // two fingers are down: begin a pinch
  | 'startMove'     // three fingers are down: begin a page move
  | 'stopGesture'   // a finger lifted: the fingers that remain do nothing
  | 'endGesture';   // the last finger lifted

export type Gesture = 'zoom' | 'move' | 'idle';

export class InputPolicy {
  private drawId: number | null = null;
  private drawKind: PointerKind | null = null;
  private penDown = false;
  private penUpAt = -Infinity;
  /** Touch pointers that are down and were not rejected as a palm. */
  private touches = new Set<number>();
  gesture: Gesture | null = null;

  constructor(private readonly palmMs = 500) {}

  down(id: number, kind: PointerKind, time: number): Effect[] {
    const effects: Effect[] = [];

    if (kind === 'pen') {
      if (this.drawId !== null && this.drawKind !== 'touch') return effects;   // a mouse or another pen draws already
      if (this.drawId !== null) effects.push('cancelDraw');
      if (this.gesture !== null) effects.push('endGesture');
      this.gesture = null;
      this.touches.clear();
      this.penDown = true;
      this.drawId = id;
      this.drawKind = kind;
      effects.push('startDraw');
      return effects;
    }

    if (kind === 'touch') {
      if (this.penDown || time - this.penUpAt < this.palmMs) return effects;   // palm
      this.touches.add(id);
      if (this.touches.size >= 2) {
        if (this.drawId !== null && this.drawKind === 'touch') {
          this.drawId = this.drawKind = null;
          effects.push('cancelDraw');
        }
        this.gesture = this.touches.size === 2 ? 'zoom' : 'move';
        effects.push(this.gesture === 'zoom' ? 'startZoom' : 'startMove');
        return effects;
      }
    }

    if (this.drawId !== null || this.gesture !== null) return effects;
    this.drawId = id;
    this.drawKind = kind;
    effects.push('startDraw');
    return effects;
  }

  /** `cancelled`: the system took the pointer away (pointercancel). */
  up(id: number, kind: PointerKind, time: number, cancelled = false): Effect[] {
    if (kind === 'pen') {
      this.penDown = false;
      this.penUpAt = time;
    }
    if (this.touches.delete(id) && this.gesture !== null) {
      if (this.touches.size === 0) {
        this.gesture = null;
        return ['endGesture'];
      }
      if (this.gesture !== 'idle') {
        this.gesture = 'idle';
        return ['stopGesture'];
      }
      return [];
    }
    if (id !== this.drawId) return [];
    const wasTouch = this.drawKind === 'touch';
    this.drawId = this.drawKind = null;
    // A cancelled touch is one the system took away, for example a palm.
    return [cancelled && wasTouch ? 'cancelDraw' : 'commitDraw'];
  }

  role(id: number): 'draw' | 'gesture' | 'none' {
    if (id === this.drawId) return 'draw';
    if (this.gesture !== null && this.touches.has(id)) return 'gesture';
    return 'none';
  }

  /** The touch pointers that take part in a gesture, in the order they landed. */
  touchIds(): number[] {
    return [...this.touches];
  }

  get drawing(): boolean {
    return this.drawId !== null;
  }

  /** The window lost focus or the page changed: finish what is in progress. */
  reset(): Effect[] {
    const effects: Effect[] = [];
    if (this.drawId !== null) effects.push('commitDraw');
    if (this.gesture !== null) effects.push('endGesture');
    this.drawId = this.drawKind = null;
    this.gesture = null;
    this.touches.clear();
    this.penDown = false;
    return effects;
  }
}
