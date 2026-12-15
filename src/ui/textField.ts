import { PAGE_H, PAGE_W } from '../model';
import { INK_COLOR } from '../render';
import { TEXT_FONT, TEXT_LINE, TEXT_SIZES } from '../texts';

let measurer: CanvasRenderingContext2D | null | undefined;

/** The width of one line of text at font size 1, as the canvas draws it. */
export function measureLine(line: string): number {
  if (measurer === undefined) measurer = document.createElement('canvas').getContext('2d');
  if (!measurer) return line.length * 0.5;
  measurer.font = `100px ${TEXT_FONT}`;   // browsers round small font sizes
  return measurer.measureText(line).width / 100;
}

/** Room kept between the field and the keyboard or the top of the screen, CSS pixels. */
const KEYBOARD_ROOM = 16;

export type FieldEvents = {
  /** The user picked a size in the field's size buttons. */
  sizePicked(index: number): void;
  /** The field lost the focus, for example after a tap on a tool button. */
  left(): void;
};

/**
 * The field where a text is typed. It sits on the page at the place and size of the
 * text, so the text stays in place when the field closes and the canvas draws it. Above
 * the field are the size buttons. When the on-screen keyboard covers the field, the
 * page moves up until the field shows, and moves back when the field closes.
 */
export class TextField {
  private box: HTMLDivElement | null = null;
  private input: HTMLDivElement | null = null;
  private sizeButtons: HTMLButtonElement[] = [];
  private lift = 0;
  private readonly onViewport = () => this.keepInView();

  constructor(
    private readonly pageEl: HTMLElement,
    private readonly events: FieldEvents,
  ) {}

  get isOpen(): boolean {
    return this.box !== null;
  }

  /** The typed text. */
  get text(): string {
    return this.input?.innerText ?? '';
  }

  /** Opens the field at (x, y) on the page, in mm, with a text in it, and puts the caret at its end. */
  open(x: number, y: number, size: number, text: string): void {
    this.close();
    const box = document.createElement('div');
    box.className = 'textField';
    box.dataset.noInk = '';
    box.style.left = `${(x / PAGE_W) * 100}%`;
    box.style.top = `${(y / PAGE_H) * 100}%`;

    const sizes = document.createElement('div');
    sizes.className = 'textSizes';
    sizes.setAttribute('role', 'group');
    sizes.setAttribute('aria-label', 'Text size');
    this.sizeButtons = TEXT_SIZES.map((_, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `textSize s${i}`;
      b.textContent = 'A';
      b.setAttribute('aria-label', ['Small', 'Medium', 'Large'][i]);
      // The field keeps the focus, so the keyboard stays open.
      b.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
      b.addEventListener('mousedown', e => e.preventDefault());
      b.addEventListener('pointerup', () => this.events.sizePicked(i));
      sizes.appendChild(b);
      return b;
    });

    const input = document.createElement('div');
    input.className = 'textInput selectable';
    input.setAttribute('role', 'textbox');
    input.setAttribute('aria-label', 'Text');
    input.setAttribute('aria-multiline', 'true');
    input.dir = 'auto';
    input.spellcheck = false;
    try {
      input.contentEditable = 'plaintext-only';
    } catch {
      input.contentEditable = 'true';   // browsers without plain-text editing
    }
    input.style.fontFamily = TEXT_FONT;
    input.style.lineHeight = String(TEXT_LINE);
    input.style.color = INK_COLOR;
    input.textContent = text;
    input.addEventListener('input', () => this.keepInView());
    input.addEventListener('blur', () => {
      if (this.input === input) this.events.left();
    });
    input.addEventListener('keydown', e => {
      if (e.key === 'Escape') input.blur();
    });

    box.append(sizes, input);
    this.pageEl.appendChild(box);
    this.box = box;
    this.input = input;
    this.setSize(size);

    input.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(input);
    range.collapse(false);
    const selection = getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);

    visualViewport?.addEventListener('resize', this.onViewport);
    visualViewport?.addEventListener('scroll', this.onViewport);
    this.keepInView();
  }

  setSize(size: number): void {
    if (!this.input) return;
    this.input.style.fontSize = `calc(var(--mm, 1px) * ${size})`;
    this.sizeButtons.forEach((b, i) => b.classList.toggle('on', TEXT_SIZES[i] === size));
    this.keepInView();
  }

  /** Removes the field and puts the page back. The text is not kept: read it first. */
  close(): void {
    const box = this.box;
    if (!box) return;
    this.box = this.input = null;
    this.sizeButtons = [];
    box.remove();
    visualViewport?.removeEventListener('resize', this.onViewport);
    visualViewport?.removeEventListener('scroll', this.onViewport);
    this.setLift(0);
    // iOS can leave the page scrolled after its keyboard goes away.
    if (window.scrollY || window.scrollX) window.scrollTo(0, 0);
  }

  /** Moves the page up, as far as needed, so that the keyboard does not cover the field. */
  private keepInView(): void {
    const box = this.box;
    if (!box) return;
    const vv = window.visualViewport;
    const top = vv ? vv.offsetTop : 0;
    const bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
    const rect = box.getBoundingClientRect();
    const sizes = box.querySelector('.textSizes')!.getBoundingClientRect();
    // Where the field and its size buttons are without the lift.
    const fieldTop = Math.min(rect.top, sizes.top) + this.lift;
    const fieldBottom = rect.bottom + this.lift;
    let lift = Math.max(0, fieldBottom + KEYBOARD_ROOM - bottom);
    lift = Math.min(lift, Math.max(0, fieldTop - top - KEYBOARD_ROOM));   // the top of the field stays on screen
    this.setLift(lift);
  }

  private setLift(lift: number): void {
    if (Math.abs(lift - this.lift) < 1 && lift !== 0) return;
    this.lift = lift;
    this.pageEl.style.translate = lift ? `0 ${-Math.round(lift)}px` : '';
  }
}
