import type { Score, Stroke } from './model';

/**
 * An erase command keeps the stroke list of the page before and after the eraser drag.
 * Strokes are never changed after they are made, so the lists share them.
 */
export type Command =
  | { type: 'addStroke'; page: number; stroke: Stroke }
  | { type: 'erase'; page: number; before: Stroke[]; after: Stroke[] }
  | { type: 'addPage' }
  | { type: 'rename'; before: string; after: string };

function apply(score: Score, c: Command): void {
  if (c.type === 'addStroke') score.pages[c.page].strokes.push(c.stroke);
  else if (c.type === 'erase') score.pages[c.page].strokes = c.after.slice();
  else if (c.type === 'rename') score.name = c.after;
  else score.pages.push({ strokes: [] });
}

function revert(score: Score, c: Command): void {
  if (c.type === 'addStroke') {
    const strokes = score.pages[c.page].strokes;
    const i = strokes.lastIndexOf(c.stroke);
    if (i >= 0) strokes.splice(i, 1);
  } else if (c.type === 'erase') {
    score.pages[c.page].strokes = c.before.slice();
  } else if (c.type === 'rename') {
    score.name = c.before;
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
   * Removes a stroke that was the last action, as if the user never drew it. There is
   * no redo for it. Used for the dot that the first tap of a double tap leaves.
   * Returns false, and changes nothing, when the stroke is not the last action.
   */
  discard(score: Score, stroke: Stroke): boolean {
    const last = this.undoStack.at(-1);
    if (!last || last.type !== 'addStroke' || last.stroke !== stroke) return false;
    this.undoStack.pop();
    revert(score, last);
    return true;
  }

  clear(): void {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
  }
}

/** The page to show after a command was done, undone or redone, so the user sees the change. */
export function pageToShow(c: Command, score: Score, currentPage: number, direction: 'undo' | 'redo' = 'redo'): number {
  if (c.type === 'rename') return currentPage;
  if (c.type !== 'addPage') return c.page;
  return direction === 'undo' ? Math.min(currentPage, score.pages.length - 1) : score.pages.length - 1;
}
