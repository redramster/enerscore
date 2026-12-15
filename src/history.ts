import { layout } from './layout';
import type { LineOptions, Page, PageText, Score, Stroke } from './model';

/**
 * An erase command keeps the stroke list of the page before and after the eraser drag.
 * Strokes are never changed after they are made, so the lists share them.
 */
export type Command =
  | { type: 'addStroke'; page: number; stroke: Stroke }
  /** Strokes that are one action, for example a note head and its dot. */
  | { type: 'addStrokes'; page: number; strokes: Stroke[] }
  | { type: 'erase'; page: number; before: Stroke[]; after: Stroke[] }
  /** A placed note changed to another kind. */
  | { type: 'change'; page: number; before: Stroke[]; after: Stroke[] }
  | { type: 'addPage' }
  | { type: 'removePage'; page: number; removed: Page }
  /** The whole score transposed: every page's strokes and line options before and after. */
  | { type: 'transpose'; before: Page[]; after: Page[] }
  /** The options of one line of a page: bars, time signature, repeats, voltas. */
  | { type: 'lineOptions'; page: number; line: number; before: LineOptions | null; after: LineOptions | null }
  | { type: 'rename'; before: string; after: string }
  /** The typed texts of a page: one placed, changed, moved or taken out. */
  | { type: 'texts'; page: number; before: PageText[]; after: PageText[] };

function setTexts(page: Page, texts: PageText[]): void {
  if (texts.length) page.texts = texts.slice();
  else delete page.texts;
}

function setLine(page: Page, line: number, options: LineOptions | null): void {
  const lines = (page.lines ?? []).slice();
  while (lines.length <= line) lines.push(null);
  lines[line] = options;
  page.lines = lines;
}

/** Copies of the pages, so later changes to the score never change the copies kept for undo. */
const copyPages = (pages: Page[]): Page[] =>
  pages.map(p => ({ strokes: p.strokes.slice(), ...(p.lines ? { lines: p.lines.slice() } : {}), ...(p.texts ? { texts: p.texts.slice() } : {}) }));

function apply(score: Score, c: Command): void {
  if (c.type === 'addStroke') score.pages[c.page].strokes.push(c.stroke);
  else if (c.type === 'addStrokes') score.pages[c.page].strokes.push(...c.strokes);
  else if (c.type === 'erase' || c.type === 'change') score.pages[c.page].strokes = c.after.slice();
  else if (c.type === 'rename') score.name = c.after;
  else if (c.type === 'texts') setTexts(score.pages[c.page], c.after);
  else if (c.type === 'removePage') score.pages.splice(c.page, 1);
  else if (c.type === 'lineOptions') setLine(score.pages[c.page], c.line, c.after);
  else if (c.type === 'transpose') score.pages = copyPages(c.after);
  else score.pages.push(blankPage(score));
}

/** A new page keeps the key of the last line before it, so the music goes on in its key. */
function blankPage(score: Score): Page {
  const key = layout(score, score.pages.length - 1).systems.at(-1)?.key ?? 0;
  if (!key) return { strokes: [] };
  const count = layout({ ...score, pages: [...score.pages, { strokes: [] }] }, score.pages.length).systems.length;
  return { strokes: [], lines: Array.from({ length: count }, () => ({ key })) };
}

function revert(score: Score, c: Command): void {
  if (c.type === 'addStroke') {
    const strokes = score.pages[c.page].strokes;
    const i = strokes.lastIndexOf(c.stroke);
    if (i >= 0) strokes.splice(i, 1);
  } else if (c.type === 'addStrokes') {
    const strokes = score.pages[c.page].strokes;
    for (const s of c.strokes) {
      const i = strokes.lastIndexOf(s);
      if (i >= 0) strokes.splice(i, 1);
    }
  } else if (c.type === 'erase' || c.type === 'change') {
    score.pages[c.page].strokes = c.before.slice();
  } else if (c.type === 'rename') {
    score.name = c.before;
  } else if (c.type === 'texts') {
    setTexts(score.pages[c.page], c.before);
  } else if (c.type === 'removePage') {
    score.pages.splice(c.page, 0, c.removed);
  } else if (c.type === 'lineOptions') {
    setLine(score.pages[c.page], c.line, c.before);
  } else if (c.type === 'transpose') {
    score.pages = copyPages(c.before);
  } else {
    score.pages.pop();
  }
}

/** Undo and redo for one open score. The history is not saved in the file. */
export class History {
  private undoStack: Command[] = [];
  private redoStack: Command[] = [];

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }
  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  /** Applies a command and records it. */
  exec(score: Score, c: Command): void {
    apply(score, c);
    this.record(c);
  }

  /** Records a command that the caller already applied to the score. */
  record(c: Command): void {
    this.undoStack.push(c);
    this.redoStack.length = 0;
  }

  undo(score: Score): Command | null {
    const c = this.undoStack.pop();
    if (!c) return null;
    revert(score, c);
    this.redoStack.push(c);
    return c;
  }

  redo(score: Score): Command | null {
    const c = this.redoStack.pop();
    if (!c) return null;
    apply(score, c);
    this.undoStack.push(c);
    return c;
  }

  /**
   * Removes the last action, as if the user never did it. There is no redo for it.
   * Used for the mark that the first tap of a double tap on the title leaves.
   * Returns false, and changes nothing, when the command is not the last action.
   */
  discard(score: Score, c: Command): boolean {
    if (this.undoStack.at(-1) !== c) return false;
    this.undoStack.pop();
    revert(score, c);
    return true;
  }

  /**
   * Replaces the last action with another one, so that one undo removes the result.
   * Used when a quick second tap changes the note that the first tap placed.
   * Returns false, and changes nothing, when `previous` is not the last action.
   */
  replaceLast(score: Score, previous: Command, next: Command): boolean {
    if (!this.discard(score, previous)) return false;
    this.exec(score, next);
    return true;
  }

  /**
   * Replaces the last few actions with one other action, so that one undo removes the
   * result. Used when the strokes of a written letter become a typed chord.
   * Returns false, and changes nothing, when `previous` are not the last actions in order.
   */
  replaceLastMany(score: Score, previous: Command[], next: Command): boolean {
    const tail = this.undoStack.slice(-previous.length);
    if (previous.length === 0 || tail.length !== previous.length || tail.some((c, i) => c !== previous[i])) return false;
    for (const c of [...previous].reverse()) this.discard(score, c);
    this.exec(score, next);
    return true;
  }

  clear(): void {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
  }
}

/** The page to show after a command was done, undone or redone, so the user sees the change. */
export function pageToShow(c: Command, score: Score, currentPage: number, direction: 'undo' | 'redo' = 'redo'): number {
  if (c.type === 'rename' || c.type === 'transpose') return Math.min(currentPage, score.pages.length - 1);
  // After a page is removed, show the page before it. After undo, show the page again.
  if (c.type === 'removePage') return direction === 'undo' ? c.page : Math.max(c.page - 1, 0);
  if (c.type !== 'addPage') return c.page;
  return direction === 'undo' ? Math.min(currentPage, score.pages.length - 1) : score.pages.length - 1;
}
