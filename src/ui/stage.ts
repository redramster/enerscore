import { eraseAlong } from '../eraser';
import { InputPolicy, type Effect, type PointerKind } from '../input';
import { inTitleBox, layout } from '../layout';
import { PAGE_H, PAGE_W, type Score, type Stroke } from '../model';
import { canvasText, drawInkLayer, drawStaffLayer, setInkStyle } from '../render';
import type { PdfPages } from '../pdfdoc';
import { isRepeatTap } from '../notes';
import { isDoubleTap, isTap, type Tap } from '../tap';
import { type Anchor, anchor, canvasRatio, clampZoom, fit, type Fit, nextView, nextZoom, pageSize, placeAxis, swipeDirection, tapTurn, zoomAbout, zoomLabel, zoomSteps } from '../view';
import { $ } from './dom';

/** Eraser radii for the sizes Small, Medium and Large, mm. */
export const ERASER_RADII = [1.2, 2.5, 5] as const;
/** Pointer samples closer than this to the last point are dropped, mm. */
const MIN_STEP = 0.15;
const PALM_MS = 500;

export type Tool = { kind: 'pen'; width: number } | { kind: 'eraser'; radius: number } | { kind: 'text' };

/** What the stage needs from the app. */
export type StageHost = {
  score(): Score | null;
  pageIndex(): number;
  /** The pages of the open PDF, or null for a score, or while the PDF is still loading. */
  pdf(): PdfPages | null;
  tool(): Tool;
  /** The user finished a stroke. The stage has not added it to the score. */
  strokeDone(stroke: Stroke): void;
  /** The user finished an eraser drag. The stage has already changed the page. */
  eraseDone(before: Stroke[], after: Stroke[]): void;
  zoomLabelChanged(label: string): void;
  /**
   * The user double tapped the score title. `firstTapStroke` is the dot that the first
   * tap left with the pen, which the app must remove. The second tap left nothing.
   */
  /** A tap with the pen. repeat: a quick tap on the same spot as the previous pen tap. */
  noteTapped(x: number, y: number, repeat: boolean): void;
  /** firstTapMarked: the first of the two taps placed a note that the app must remove. */
  titleDoubleTapped(firstTapMarked: boolean): void;
  /** True when something that can move (a note, a chord name) is under the pen, so holding still there picks it up. */
  canPickUp(x: number, y: number): boolean;
  /** Picks up what is under the pen. False when there is nothing. */
  pickUp(x: number, y: number): boolean;
  /** Picks up the chord whose box is under the pen, at once. False when there is none. */
  grabChord(x: number, y: number): boolean;
  /** What was picked up moved by (dx, dy) from where it was picked up. */
  dragPicked(dx: number, dy: number): void;
  dropPicked(): void;
  cancelPicked(): void;
  /** Full screen: a swipe turns the page. */
  swipePage(direction: 'next' | 'prev'): void;
  /** The text tool: the index of the typed text at (x, y), or null. */
  textAt(x: number, y: number): number | null;
  /** A tap with the text tool. at: the text under it, or null. double: the second tap of a double tap on that text. */
  textTapped(x: number, y: number, at: number | null, double: boolean): void;
  /** A text is dragged by (dx, dy) from where it was. */
  dragText(at: number, dx: number, dy: number): void;
  dropText(): void;
  cancelTextDrag(): void;
  /** Closes the text field, if one is open, and keeps what was typed. True when a field was open. */
  closeText(): boolean;
};

/** Holding the pen this long, and this still, on a note picks it up. */
const HOLD_MS = 350;
const HOLD_STILL = 1;
/** In full screen, a finger that moves this many CSS pixels mostly up or down scrolls the page. */
const SCROLL_START = 10;

/**
 * The page on screen: two canvases (staves below, ink above), the zoom and position
 * of the page, and the pointer input. The rules for the input are in InputPolicy and
 * the maths for the view is in view.ts. This class connects them to the DOM.
 */
export class Stage {
  private readonly stageEl = $('stage');
  private readonly pageEl = $('page');
  private readonly staffCanvas = $<HTMLCanvasElement>('staff');
  private readonly inkCanvas = $<HTMLCanvasElement>('ink');
  private readonly eraserCursor = $('eraserCursor');
  private readonly dragIcon = $('dragIcon');
  private readonly staffCtx = this.staffCanvas.getContext('2d')!;
  private readonly inkCtx = this.inkCanvas.getContext('2d')!;
  private readonly policy = new InputPolicy(PALM_MS);

  // View. Zoom is a multiple of the full-width size, so 1 is 100%. A pinch and the size
  // button both set it.
  private fit: Fit = { kWidth: 1, kPage: 1, pad: 14 };
  private zoom = 1;
  /** Full screen: the whole page shows, nothing draws, and a swipe turns the page. */
  private reading = false;
  /** The first finger or pen in full screen: where it started, where it was last, and whether it scrolls the page. */
  private swipe: { id: number; x: number; y: number; lastY: number; time: number; scrolling: boolean } | null = null;
  private x = 0;
  private y = 14;
  private w = 0;
  private h = 0;

  // Drawing in progress.
  private stroke: Stroke | null = null;
  private eraseBefore: Stroke[] | null = null;
  private lastErase: [number, number] | null = null;
  private pageRect: DOMRect | null = null;
  /** Where and when the drawing pointer landed, and how far it moved away from there. */
  private press: { time: number; x: number; y: number; travel: number } | null = null;
  /** A press on a note or chord that may turn into a pickup if the pen stays still. */
  private hold: { timer: number; x: number; y: number } | null = null;
  /** The point where a note or chord was picked up, while it is being dragged. */
  /** grabbed: picked up at the press, from a chord's box. Lifted without moving, it is a tap. */
  private drag: { x: number; y: number; grabbed?: boolean } | null = null;
  /** The text tool: the typed text under the pointer, which moves with it. */
  private textDrag: { at: number; x: number; y: number } | null = null;
  /** The last tap on a typed text, kept to see whether the next tap makes it a double tap. */
  private lastTextTap: (Tap & { at: number }) | null = null;
  /** The last tap on the score title, kept to see whether the next tap makes it a double tap. */
  private lastTitleTap: (Tap & { marked: boolean }) | null = null;
  private lastNoteTap: Tap | null = null;
  private inkFrame = 0;

  // Gesture in progress.
  private readonly touchPoints = new Map<number, [number, number]>();
  private pinch: { distance: number; zoom: number; anchor: Anchor } | null = null;
  /** The page box was resized and the canvases still have the old size. */
  private stale = false;
  private wheelTimer = 0;

  constructor(private readonly host: StageHost) {
    const s = this.stageEl;
    s.addEventListener('pointerdown', e => this.onDown(e));
    s.addEventListener('pointermove', e => this.onMove(e));
    s.addEventListener('pointerup', e => this.onUp(e));
    s.addEventListener('pointercancel', e => this.onUp(e));
    s.addEventListener('pointerleave', () => {
      if (!this.policy.drawing) this.eraserCursor.style.display = 'none';
    });
    s.addEventListener('wheel', e => this.onWheel(e), { passive: false });
    window.addEventListener('blur', () => this.finishInput());
    window.addEventListener('resize', () => this.refit());
    // Typed texts drawn before their font arrived are drawn again with it.
    document.fonts?.addEventListener('loadingdone', () => this.redrawInk());
  }

  // ---------------------------------------------------------------- view

  private currentZoom(): number {
    // Full screen: the whole page when the screen is taller than wide, else the full width, which scrolls.
    if (this.reading) return this.stageEl.clientWidth > this.stageEl.clientHeight ? 1 : zoomSteps(this.fit)[0];
    return clampZoom(this.zoom, this.fit);
  }

  private zoomLabel(): string {
    return zoomLabel(this.currentZoom());
  }

  /** Puts the page box at (x, y), kept on screen. */
  private place(): void {
    this.x = placeAxis(this.x, this.w, this.stageEl.clientWidth, this.fit.pad);
    this.y = placeAxis(this.y, this.h, this.stageEl.clientHeight, this.fit.pad);
    this.pageEl.style.left = `${Math.round(this.x)}px`;
    this.pageEl.style.top = `${Math.round(this.y)}px`;
  }

  /** Sizes the page for the stage and the zoom, and draws both canvases at that size. */
  refit(): void {
    if (!this.host.score()) {
      this.pageEl.style.display = 'none';
      return;
    }
    const sw = this.stageEl.clientWidth;
    const sh = this.stageEl.clientHeight;
    if (sw < 20 || sh < 20) return;
    this.fit = fit(sw, sh);
    ({ w: this.w, h: this.h } = pageSize(this.currentZoom(), this.fit));
    this.pageEl.style.display = 'block';
    this.pageEl.style.width = `${this.w}px`;
    this.pageEl.style.height = `${this.h}px`;
    this.pageEl.style.setProperty('--mm', `${this.w / PAGE_W}px`);
    this.place();

    const ratio = canvasRatio(this.w, this.h, window.devicePixelRatio || 1);
    const pw = Math.round(this.w * ratio);
    const ph = Math.round(this.h * ratio);
    for (const canvas of [this.staffCanvas, this.inkCanvas]) {
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
    }
    this.stale = false;
    this.host.zoomLabelChanged(this.zoomLabel());
    this.redraw();
  }

  /**
   * Resizes the page box only, so a pinch stays smooth: the canvases stretch until
   * refit() draws them again. The anchor stays under the stage point (cx, cy).
   */
  private zoomLive(z: number, cx: number, cy: number, a: Anchor): void {
    const next = zoomAbout(z, this.fit, cx, cy, a);
    this.zoom = next.z;
    this.w = next.w;
    this.h = next.h;
    this.x = next.x;
    this.y = next.y;
    this.pageEl.style.width = `${this.w}px`;
    this.pageEl.style.height = `${this.h}px`;
    this.pageEl.style.setProperty('--mm', `${this.w / PAGE_W}px`);
    this.place();
    this.stale = true;
    this.host.zoomLabelChanged(this.zoomLabel());
  }

  /** The size button: the next zoom step, from the top of the page. */
  nextZoom(): void {
    this.finishInput();
    this.zoom = nextZoom(this.currentZoom(), this.fit);
    this.scrollToTop();
    this.refit();
  }

  scrollToTop(): void {
    this.y = this.fit.pad;
    this.place();
  }

  /**
   * A page-turn swipe in full screen. When only part of the page shows, it first moves
   * through the page staff by staff (see nextView); at the end it turns the page. Going
   * back to the previous page shows its end.
   */
  /** Moves through the page as a page-turn swipe does. */
  turn(direction: 'next' | 'prev'): void {
    this.swipeTo(direction);
  }

  private swipeTo(direction: 'next' | 'prev'): void {
    const score = this.host.score();
    if (!score) return;
    const k = this.h / PAGE_H;   // CSS pixels per mm
    const viewTop = Math.max(0, -this.y / k);
    const viewHeight = this.stageEl.clientHeight / k;
    const staffs = layout(score, this.host.pageIndex()).systems.map(sys => ({ top: sys.top, bottom: sys.bottom }));
    const target = nextView(staffs, viewTop, viewHeight, PAGE_H, direction);
    if (target === 'turn') {
      const before = this.host.pageIndex();
      this.host.swipePage(direction);
      if (direction === 'prev' && this.host.pageIndex() !== before) {
        this.y = -Infinity;   // place() stops it at the end of the page
        this.place();
      }
      return;
    }
    this.y = -target * k;
    this.place();
  }

  // ---------------------------------------------------------------- drawing the page

  private prepare(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D): void {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(canvas.width / PAGE_W, 0, 0, canvas.height / PAGE_H, 0, 0);   // from here on: page units (mm)
  }

  redrawStaff(): void {
    const score = this.host.score();
    if (!score) return;
    this.prepare(this.staffCanvas, this.staffCtx);
    if (score.pdf) return this.drawPdfPage(score);
    drawStaffLayer(this.staffCtx, score, this.host.pageIndex(), canvasText(this.staffCtx));
  }

  /**
   * Draws the PDF page under the ink. The last drawing of the page shows at once, even
   * at another zoom; a sharp one for this size follows, and then the next page is drawn
   * ahead so a page turn shows at once.
   */
  private drawPdfPage(score: Score): void {
    const pdf = this.host.pdf();
    if (!pdf) return;
    const index = this.host.pageIndex();
    const shown = pdf.image(index);
    if (shown) this.staffCtx.drawImage(shown.image, shown.box.x, shown.box.y, shown.box.w, shown.box.h);
    const width = this.staffCanvas.width;
    void pdf.render(index, width).then(fresh => {
      const same = this.host.score() === score && this.host.pageIndex() === index;
      if (fresh && same) this.redrawStaff();
      if (same && index + 1 < pdf.count) void pdf.render(index + 1, width);
    });
  }

  redrawInk(): void {
    const score = this.host.score();
    if (!score) return;
    this.prepare(this.inkCanvas, this.inkCtx);
    drawInkLayer(this.inkCtx, score, this.host.pageIndex(), canvasText(this.inkCtx));
  }

  redraw(): void {
    this.redrawStaff();
    this.redrawInk();
  }

  private redrawInkSoon(): void {
    if (this.inkFrame) return;
    this.inkFrame = requestAnimationFrame(() => {
      this.inkFrame = 0;
      this.redrawInk();
    });
  }

  // ---------------------------------------------------------------- pointer input

  private kind(e: PointerEvent): PointerKind {
    return e.pointerType === 'pen' ? 'pen' : e.pointerType === 'touch' ? 'touch' : 'mouse';
  }

  /** Full screen on or off. The zoom from before comes back when it ends. */
  setReading(on: boolean): void {
    this.finishInput();
    this.reading = on;
    this.swipe = null;
    this.scrollToTop();
    this.refit();
  }

  private onDown(e: PointerEvent): void {
    if (!this.host.score() || onButton(e)) return;
    if (this.reading) {
      e.preventDefault();
      if (!this.swipe) this.swipe = { id: e.pointerId, x: e.clientX, y: e.clientY, lastY: e.clientY, time: performance.now(), scrolling: false };
      return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    // A tap outside the open text field only closes it.
    if (this.host.closeText()) return;
    if (e.pointerType === 'touch') this.touchPoints.set(e.pointerId, [e.clientX, e.clientY]);
    try {
      this.stageEl.setPointerCapture(e.pointerId);
    } catch {
      // The pointer cannot be captured. Input still works while it stays over the stage.
    }
    this.run(this.policy.down(e.pointerId, this.kind(e), performance.now()), e);
  }

  private onMove(e: PointerEvent): void {
    if (onButton(e)) return;
    if (this.reading) {
      // A movement that is mostly up or down scrolls the page; one that is mostly sideways stays a swipe.
      const s = this.swipe;
      if (!s || s.id !== e.pointerId) return;
      if (!s.scrolling && Math.abs(e.clientY - s.y) > SCROLL_START && Math.abs(e.clientY - s.y) > Math.abs(e.clientX - s.x)) s.scrolling = true;
      if (s.scrolling) {
        this.y += e.clientY - s.lastY;
        this.place();
      }
      s.lastY = e.clientY;
      return;
    }
    const point = this.touchPoints.get(e.pointerId);
    const dx = point ? e.clientX - point[0] : 0;
    const dy = point ? e.clientY - point[1] : 0;
    if (point) {
      point[0] = e.clientX;
      point[1] = e.clientY;
    }

    const role = this.policy.role(e.pointerId);
    if (role === 'gesture') {
      e.preventDefault();
      if (this.policy.gesture === 'move') {
        // Each finger contributes its share, so the page follows the middle of the fingers.
        const n = this.policy.touchIds().length;
        this.x += dx / n;
        this.y += dy / n;
        this.place();
      } else if (this.policy.gesture === 'zoom' && this.pinch) {
        const g = this.pinchGeometry();
        if (g) this.zoomLive((this.pinch.zoom * g.distance) / this.pinch.distance, g.cx, g.cy, this.pinch.anchor);
      }
      return;
    }
    if (role === 'draw') {
      e.preventDefault();
      if (e.pointerType === 'mouse' && e.buttons === 0) {   // the button-up was missed
        this.run(this.policy.up(e.pointerId, 'mouse', performance.now()), e);
        return;
      }
      const events = e.getCoalescedEvents?.() ?? [];
      if (this.press && this.host.tool().kind === 'text') {
        const [px, py] = this.toPage(e);
        this.press.travel = Math.max(this.press.travel, Math.hypot(px - this.press.x, py - this.press.y));
        if (this.textDrag) {
          this.showDragIcon(px, py);
          this.host.dragText(this.textDrag.at, px - this.textDrag.x, py - this.textDrag.y);
          this.redrawInkSoon();
        }
        return;
      }
      if (this.drag) {
        const [px, py] = this.toPage(e);
        if (this.press) this.press.travel = Math.max(this.press.travel, Math.hypot(px - this.press.x, py - this.press.y));
        this.showDragIcon(px, py);
        this.host.dragPicked(px - this.drag.x, py - this.drag.y);
        this.redrawInkSoon();
        return;
      }
      for (const ev of events.length ? events : [e]) {
        const [px, py] = this.toPage(ev);
        if (this.press) this.press.travel = Math.max(this.press.travel, Math.hypot(px - this.press.x, py - this.press.y));
        if (this.hold && Math.hypot(px - this.hold.x, py - this.hold.y) > HOLD_STILL) this.cancelHold();
        if (this.stroke) this.addPenPoint(px, py);
        else if (this.eraseBefore) this.eraseTo(px, py);
      }
      if (this.eraseBefore) this.moveEraserCursor(e);
      return;
    }
    // Hover feedback for the eraser (mouse, and pens that report hover).
    if (this.host.tool().kind === 'eraser' && e.pointerType !== 'touch' && !this.policy.drawing && this.host.score()) {
      this.moveEraserCursor(e);
    }
  }

  private onUp(e: PointerEvent): void {
    if (onButton(e)) return;
    if (this.reading) {
      const s = this.swipe;
      if (s && s.id === e.pointerId) {
        this.swipe = null;
        if (s.scrolling || e.type === 'pointercancel') return;
        const dx = e.clientX - s.x;
        const dy = e.clientY - s.y;
        const ms = performance.now() - s.time;
        const box = this.stageEl.getBoundingClientRect();
        const turn = swipeDirection(dx, dy, ms) ?? tapTurn(e.clientX - box.left, box.width, dx, dy, ms);
        if (turn) this.swipeTo(turn);
      }
      return;
    }
    this.touchPoints.delete(e.pointerId);
    const effects = this.policy.up(e.pointerId, this.kind(e), performance.now(), e.type === 'pointercancel');
    if (effects.length) e.preventDefault();
    this.run(effects, e);
    if (e.pointerType !== 'mouse') this.eraserCursor.style.display = 'none';
  }

  private run(effects: Effect[], e: PointerEvent | null): void {
    for (const effect of effects) {
      if (effect === 'startDraw' && e) this.beginDraw(e);
      else if (effect === 'commitDraw') this.endDraw(false);
      else if (effect === 'cancelDraw') this.endDraw(true);
      else if (effect === 'startZoom') this.beginPinch();
      else if (effect === 'endGesture') this.endGesture();
      // startMove and stopGesture need no setup: onMove reads the gesture from the policy.
    }
  }

  /** Commits what is in progress. Call it before the score or the page changes under the input. */
  finishInput(): void {
    this.run(this.policy.reset(), null);
    this.touchPoints.clear();
  }

  // ---------------------------------------------------------------- pen and eraser

  private toPage(e: { clientX: number; clientY: number }): [number, number] {
    const r = this.pageRect!;
    return [((e.clientX - r.left) / r.width) * PAGE_W, ((e.clientY - r.top) / r.height) * PAGE_H];
  }

  private beginDraw(e: PointerEvent): void {
    const score = this.host.score();
    if (!score) return;
    this.pageRect = this.pageEl.getBoundingClientRect();
    const [px, py] = this.toPage(e);
    // A press outside the page draws nothing. The pointer still counts as the drawing
    // pointer, so it cannot start a stroke later when it moves onto the page.
    if (px < 0 || px > PAGE_W || py < 0 || py > PAGE_H) return;
    this.press = { time: performance.now(), x: px, y: py, travel: 0 };

    const tool = this.host.tool();
    if (tool.kind === 'text') {
      const at = this.host.textAt(px, py);
      this.textDrag = at === null ? null : { at, x: px, y: py };
      if (this.textDrag) this.showDragIcon(px, py);
    } else if (tool.kind === 'pen') {
      // A chord's box draws nothing: a press there takes the chord.
      if (this.host.grabChord(px, py)) {
        this.drag = { x: px, y: py, grabbed: true };
        this.showDragIcon(px, py);
        return;
      }
      if (this.host.canPickUp(px, py)) this.hold = { timer: window.setTimeout(() => this.pickUp(), HOLD_MS), x: px, y: py };
      this.stroke = { width: tool.width, points: [px, py] };
      setInkStyle(this.inkCtx);
      this.inkCtx.beginPath();
      this.inkCtx.arc(px, py, tool.width / 2, 0, Math.PI * 2);
      this.inkCtx.fill();
    } else {
      this.eraseBefore = score.pages[this.host.pageIndex()].strokes;
      this.lastErase = [px, py];
      this.eraseTo(px, py);
      this.moveEraserCursor(e);
    }
  }

  private cancelHold(): void {
    if (this.hold) window.clearTimeout(this.hold.timer);
    this.hold = null;
  }

  /** The pen stayed still on a note or chord: the stroke in progress is dropped and it follows the pen. */
  private pickUp(): void {
    const hold = this.hold;
    this.hold = null;
    if (!hold || !this.stroke || !this.host.pickUp(hold.x, hold.y)) return;
    this.stroke = null;
    this.press = null;
    this.drag = { x: hold.x, y: hold.y };
    this.showDragIcon(hold.x, hold.y);
    this.redrawInk();
  }

  private addPenPoint(px: number, py: number): void {
    const stroke = this.stroke!;
    const p = stroke.points;
    const n = p.length / 2;
    const lx = p[2 * n - 2];
    const ly = p[2 * n - 1];
    if ((px - lx) ** 2 + (py - ly) ** 2 < MIN_STEP ** 2) return;
    p.push(px, py);
    // Draw only the new piece of the curve. The full, clean redraw happens on lift.
    const c = this.inkCtx;
    c.lineWidth = stroke.width;
    c.beginPath();
    if (n === 1) {
      c.moveTo(lx, ly);
      c.lineTo(px, py);
    } else {
      const ax = p[2 * n - 4];
      const ay = p[2 * n - 3];
      c.moveTo(n === 2 ? ax : (ax + lx) / 2, n === 2 ? ay : (ay + ly) / 2);
      c.quadraticCurveTo(lx, ly, (lx + px) / 2, (ly + py) / 2);
      c.lineTo(px, py);
    }
    c.stroke();
  }

  private eraseTo(px: number, py: number): void {
    const score = this.host.score()!;
    const page = score.pages[this.host.pageIndex()];
    const [lx, ly] = this.lastErase!;
    const tool = this.host.tool();
    const strokes = eraseAlong(page.strokes, lx, ly, px, py, tool.kind === 'eraser' ? tool.radius : ERASER_RADII[1]);
    this.lastErase = [px, py];
    if (strokes !== page.strokes) {
      page.strokes = strokes;
      this.redrawInkSoon();
    }
  }

  private endDraw(cancel: boolean): void {
    this.cancelHold();
    this.dragIcon.style.display = 'none';
    if (this.drag) {
      const { grabbed } = this.drag;
      const press = this.press;
      this.drag = null;
      this.press = null;
      const tap = grabbed && !cancel && press && isTap(performance.now() - press.time, press.travel);
      if (cancel || tap) this.host.cancelPicked();
      else this.host.dropPicked();
      // A tap on a chord's box opens the chord dialog.
      if (tap) this.host.noteTapped(press.x, press.y, false);
      this.redrawInk();
      return;
    }
    const score = this.host.score();
    const press = this.press;
    this.press = null;

    const now = performance.now();
    const tap: Tap | null = !cancel && press && score && isTap(now - press.time, press.travel) ? { time: now, x: press.x, y: press.y } : null;
    if (press && this.host.tool().kind === 'text') return this.endText(tap, cancel);
    // A tap on the score title. The second one in a short time asks for a rename.
    const titleTap = tap && inTitleBox(score!, this.host.pageIndex(), tap.x, tap.y) ? tap : null;
    const first = this.lastTitleTap;
    this.lastTitleTap = null;
    if (titleTap && isDoubleTap(first, titleTap)) {
      this.endDraw(true);   // the second tap leaves no mark
      this.lastNoteTap = null;
      this.host.titleDoubleTapped(first!.marked);
      return;
    }

    if (this.stroke) {
      const stroke = this.stroke;
      this.stroke = null;
      if (tap) {
        // A tap with the pen places a note head instead of a pen dot.
        const repeat = isRepeatTap(this.lastNoteTap, tap);
        this.lastNoteTap = tap;
        this.host.noteTapped(tap.x, tap.y, repeat);
      } else if (!cancel) {
        this.lastNoteTap = null;
        this.host.strokeDone(stroke);
      }
      if (titleTap) this.lastTitleTap = { ...titleTap, marked: true };
      this.redrawInk();
    } else if (this.eraseBefore && score) {
      const before = this.eraseBefore;
      this.eraseBefore = null;
      this.lastErase = null;
      this.lastNoteTap = null;
      const page = score.pages[this.host.pageIndex()];
      if (cancel) page.strokes = before;
      else if (page.strokes !== before) this.host.eraseDone(before, page.strokes);
      if (titleTap) this.lastTitleTap = { ...titleTap, marked: false };
      this.redrawInk();
    }
  }

  /** The end of a press with the text tool: a drag moves the text, a tap opens a field, a double tap edits the text. */
  private endText(tap: Tap | null, cancel: boolean): void {
    const drag = this.textDrag;
    this.textDrag = null;
    this.lastTitleTap = this.lastNoteTap = null;
    if (cancel || !tap) {
      if (drag && cancel) this.host.cancelTextDrag();
      else if (drag) this.host.dropText();
      this.lastTextTap = null;
      this.redrawInk();
      return;
    }
    if (drag) this.host.cancelTextDrag();
    const double = !!drag && this.lastTextTap?.at === drag.at && isDoubleTap(this.lastTextTap, tap);
    this.lastTextTap = drag && !double ? { ...tap, at: drag.at } : null;
    this.host.textTapped(tap.x, tap.y, drag?.at ?? null, double);
    this.redrawInk();
  }

  /** Shows the drag icon beside the pen at (px, py) on the page: the object under the pen is caught. */
  private showDragIcon(px: number, py: number): void {
    const style = this.dragIcon.style;
    style.left = `${(px / PAGE_W) * 100}%`;
    style.top = `${(py / PAGE_H) * 100}%`;
    style.display = 'block';
  }

  private moveEraserCursor(e: { clientX: number; clientY: number }): void {
    const r = this.pageEl.getBoundingClientRect();
    const tool = this.host.tool();
    const d = (tool.kind === 'eraser' ? tool.radius : ERASER_RADII[1]) * 2 * (r.width / PAGE_W);
    this.eraserCursor.style.width = this.eraserCursor.style.height = `${d}px`;
    this.eraserCursor.style.display = 'block';
    this.eraserCursor.style.transform = `translate(${e.clientX - r.left - d / 2}px, ${e.clientY - r.top - d / 2}px)`;
  }

  hideEraserCursor(): void {
    this.eraserCursor.style.display = 'none';
  }

  // ---------------------------------------------------------------- zoom and move

  /** Distance between the two pinch fingers and their middle, in stage coordinates. */
  private pinchGeometry(): { distance: number; cx: number; cy: number } | null {
    const [a, b] = this.policy.touchIds().map(id => this.touchPoints.get(id));
    if (!a || !b) return null;
    const r = this.stageEl.getBoundingClientRect();
    return { distance: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, cx: (a[0] + b[0]) / 2 - r.left, cy: (a[1] + b[1]) / 2 - r.top };
  }

  private beginPinch(): void {
    const g = this.pinchGeometry();
    this.pinch = g && { distance: g.distance, zoom: this.currentZoom(), anchor: anchor(g.cx, g.cy, this.x, this.y, this.w, this.h) };
  }

  private endGesture(): void {
    this.pinch = null;
    if (this.stale) this.refit();   // draw the canvases at the new size
  }

  private onWheel(e: WheelEvent): void {
    if (!this.host.score()) return;
    e.preventDefault();
    if (e.ctrlKey && !this.reading) {   // a trackpad pinch, or Ctrl + wheel
      const r = this.stageEl.getBoundingClientRect();
      const cx = e.clientX - r.left;
      const cy = e.clientY - r.top;
      this.zoomLive(this.currentZoom() * Math.exp(-e.deltaY * 0.01), cx, cy, anchor(cx, cy, this.x, this.y, this.w, this.h));
      clearTimeout(this.wheelTimer);
      this.wheelTimer = window.setTimeout(() => this.refit(), 150);
      return;
    }
    this.x -= e.deltaX;
    this.y -= e.deltaY;
    this.place();
  }
}

/** Buttons on the page, such as a line's options button, take their own taps: no ink. */
function onButton(e: Event): boolean {
  return e.target instanceof Element && e.target.closest('[data-no-ink]') !== null;
}
