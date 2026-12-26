import { Autosaver } from '../autosave';
import type { Account, AuthState, GoogleAuth } from '../google/auth';
import { loadGoogle } from '../google/gis';
import { History, pageToShow, type Command } from '../history';
import {
  addPlaylist, addScore, deletePlaylist, deleteScore, duplicateScore, listPlaylists, listScores, loadScore, markExported, hasUnversionedChanges, renameScore, saveScore, savePlaylist, type Entry, addPdf, addScoreWithPdf, loadFile,
} from '../library';
import { moveItem, placeInPlaylist, withScore, withScores, type Playlist } from '../playlists';
import { layout, ledgerLines, snapToStave } from '../layout';
import { cleanLine, createScore, fileName, PEN_WIDTHS, serializeScore, type Arrangement, type LineOptions, type Score } from '../model';
import { changeNote, findNoteAt, kindForTaps, noteStrokes } from '../notes';
import { dropNote, moveStemTip, noteParts, seatSign, shiftStrokes, stemTipAt, type NoteParts, type TipParts } from '../notemove';
import { findArcAt, toggleTriplet } from '../arcs';
import { changeBeams, findBeamAt } from '../beams';
import { changeFlags, findStemAt } from '../flags';
import { changeSymbol, findSymbolAt, placedSymbols, type PlacedSymbol } from '../symbols';
import { restHeight, restStrokes, type RestKind } from '../rests';
import { nearStaff, penDot, penStroke } from '../pen';
import { handDrawnStrokes, handDrawnText, scoreKey, transposeReport } from '../transpose';
import { keyName, type Interval } from '../pitch';
import { boldChords, chordBoxAt, chordStrokes, findChordAt, placedChords, setAccidental, setBass, setRoot, setSuffix, type Accidental, type Bass, type PlacedChord, type Root } from '../chords';
import { applyChordMark } from '../chordmarks';
import { readLetter } from '../letters';
import type { PageText, Stroke } from '../model';
import { DEFAULT_TEXT_SIZE_INDEX, moveText, putText, textAt, TEXT_LINE, TEXT_SIZES } from '../texts';
import { measureLine, TextField } from '../ui/textField';
import type { Paper } from '../pdf';
import { deliver, type DeliverEnv } from '../share';
import { downloadBlob, pickFiles, pickScoreFile } from '../storage/web';
import { checkPdf, importReport, openPdf, pdfName, type PdfPages } from '../pdfdoc';
import { ERASER_RADII, Stage } from '../ui/stage';
import { watchForUpdates } from '../ui/update';
import { clamp } from '../util';
import { createAuth, finishSignIn } from './googleAuth';
import { SyncRunner, type SyncView } from './syncRunner';

const isRest = (s: PlacedSymbol) => s.kind !== 'sharp' && s.kind !== 'flat' && s.kind !== 'natural';

/** The id of the open score, so a reload of the page returns to it. */
const OPEN_KEY = 'enerscore.open';

export type Dialog =
  | { kind: 'new' }
  /** entry null: the open score. */
  | { kind: 'rename'; entry: Entry | null }
  /** playlist: the row is in this playlist's view, so its menu can take it out. */
  | { kind: 'row'; entry: Entry; playlist?: Playlist }
  /** A new playlist (with the score that asked for it, if any), or a new name for one. */
  | { kind: 'playlistName'; playlist: Playlist | null; scoreId?: string }
  | { kind: 'playlistMenu'; playlist: Playlist }
  | { kind: 'scorePlaylists'; entry: Entry }
  | { kind: 'addScores'; playlist: Playlist }
  | { kind: 'pdf'; score: Score }
  | { kind: 'qr' }
  | { kind: 'removePage' }
  /** `commands`: the changes made in the dialog so far, which Cancel removes. */
  | { kind: 'chordVariations'; page: number; chord: PlacedChord; commands: Command[] }
  | { kind: 'lineOptions'; page: number; line: number; options: LineOptions; defaultBars: number }
  | { kind: 'transpose'; key: number; handDrawn: number };

/** The chords tool draws letters that become chord names. The text tool places typed text. */
export type ToolKind = 'pen' | 'line' | 'eraser' | 'chord' | 'text';

/** How long a notice stays on screen. */
const NOTICE_MS = 6000;

/** A written letter is read after the pen rests this long, so a letter can have several strokes. */
const LETTER_PAUSE_MS = 900;

export type RowAction = 'open' | 'rename' | 'duplicate' | 'playlists' | 'removeFromPlaylist' | 'export' | 'pdf' | 'saveVersion' | 'delete';

export type LibraryTab = 'scores' | 'pdfs' | 'playlists';

/** What the screen shows. A new object after every change, so React can compare it. */
export type AppView = {
  /** starting: the app reads the browser storage. */
  screen: 'starting' | 'library' | 'editor';
  entries: Entry[];
  libraryTab: LibraryTab;
  playlists: Playlist[];
  /** The playlist shown on the Playlists tab, or null for the list of playlists. */
  openPlaylist: string | null;
  scoreName: string | null;
  /** The open score changed after the last version that Drive keeps, or has none. */
  unversioned: boolean;
  /** Save version of the open score is under way. */
  savingVersion: boolean;
  /** The open score is an imported PDF: its pages are fixed and it has no staves of ours. */
  pdf: boolean;
  /** On a PDF: notes and signs snap to the staffs found on it. Off: the pen draws plain ink. */
  musicTools: boolean;
  pageIndex: number;
  pageCount: number;
  /** Full screen: no bars, the whole page, and a swipe turns the page. */
  fullScreen: boolean;
  /** In full screen, for a score opened from a playlist: the names of the pieces before and after it. */
  playlistNav: { prev: string | null; next: string | null } | null;
  /** Where the options button of each line of the page goes, in page units (mm). */
  lineButtons: { line: number; x: number; y: number }[];
  toolKind: ToolKind;
  penIndex: number;
  /** The eraser size: Small, Medium or Large. */
  eraserIndex: number;
  canUndo: boolean;
  canRedo: boolean;
  zoomLabel: string;
  dialog: Dialog | null;
  /** A short line at the bottom of the screen that goes away by itself. */
  notice: string | null;
  auth: { state: AuthState; account: Account | null; problem: string | null };
  sync: SyncView;
};

const isField = (t: EventTarget | null) => t instanceof Element && t.closest('input, select, textarea, .selectable') !== null;

/**
 * The state of the app and everything that changes it. React components read the
 * view and call the methods. The canvas (Stage) works outside React, because pen
 * input must reach the canvas without a render in between.
 */
export class AppController {
  private score: Score | null = null;
  private currentId: string | null = null;
  private unversioned = false;
  private savingVersion = false;
  /** Counts the changes to the open score, so Save version can tell whether one came during the save. */
  private edits = 0;
  private pageIndex = 0;
  private toolKind: ToolKind = 'pen';
  private penIndex = 1;
  private eraserIndex = 1;
  private screen: AppView['screen'] = 'starting';
  private entries: Entry[] = [];
  private libraryTab: LibraryTab = 'scores';
  private playlists: Playlist[] = [];
  private openPlaylistId: string | null = null;
  private dialog: Dialog | null = null;
  private zoomLabel = '100%';
  private notice: string | null = null;
  private noticeTimer = 0;
  private fullScreen = false;
  /** The browser is in full screen for us, so leaving it ends our full screen too. */
  private askedBrowserFullScreen = false;
  private stage: Stage | null = null;
  /** The open PDF's pages, once pdf.js has read them, and the stored file they come from. */
  private pdfPages: { file: string; pages: PdfPages } | null = null;
  /** Staff detection runs one page at a time, after the page itself is drawn. */
  private staffQueue: Promise<void> = Promise.resolve();
  private readonly staffsAsked = new Set<string>();
  private mounted = false;
  private storageWarned = false;
  private updateIfReady: () => void = () => {};
  /** The note that the last pen tap placed, so a quick repeat tap can change it. */
  private note: { command: Command; taps: number; x: number; y: number } | null = null;
  /**
   * A note, stem tip or chord name being dragged: the page's strokes before, what moves,
   * and how far. A note snaps to a line or space when dropped. A stem tip moves only up
   * or down. A chord name lands where it is.
   */
  private picked: { page: number; before: Stroke[]; note: NoteParts | null; tip: TipParts | null; rest: PlacedSymbol | null; places: number[]; dx: number; dy: number } | null = null;
  /**
   * The text being typed in the text field: where, at what size, and the page's texts
   * before. at: its place in the page's list when it was there before, or null for a
   * new text. While it is typed, the text is out of the list, so the canvas does not
   * draw it under the field.
   */
  private typing: { page: number; at: number | null; x: number; y: number; size: number; before: PageText[] } | null = null;
  /** A typed text being dragged with the text tool: the page's texts before. */
  private textDrag: { page: number; before: PageText[] } | null = null;
  private textSizeIndex = DEFAULT_TEXT_SIZE_INDEX;
  private textField: TextField | null = null;
  /** The strokes of the letter being written with the chords tool. */
  private letter: { page: number; commands: Command[]; strokes: Stroke[]; timer: number } | null = null;
  private readonly history = new History();
  private readonly listeners = new Set<() => void>();
  private readonly saver: Autosaver<{ id: string; score: Score }>;
  private readonly auth: GoogleAuth;
  private readonly sync: SyncRunner;
  private view!: AppView;
  private readonly deliverEnv: DeliverEnv = {
    touch: navigator.maxTouchPoints > 0,
    canShare: file => typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] }),
    share: file => navigator.share({ files: [file] }),
    download: downloadBlob,
  };

  constructor() {
    this.saver = new Autosaver(
      () => (this.score && this.currentId ? { id: this.currentId, score: this.score } : null),
      async open => {
        await saveScore(open.id, open.score);
        // A short wait, so that a series of strokes is one upload.
        this.sync.request(4000);
      },
      1000,
      () => this.storageFailed(),
    );
    this.auth = createAuth(() => this.authChanged());
    this.sync = new SyncRunner(this.auth, () => this.currentId, scores => {
      if (scores && this.screen === 'library') void this.refreshLibrary();
      // The PDF of the open score may have just arrived from Drive.
      if (scores && this.score?.pdf && !this.pdfPages) void this.loadPdf(this.score.pdf.file);
      this.emit();
    });
    this.emit();
    finishSignIn(this.auth);
  }

  // ---------------------------------------------------------------- React store

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  getSnapshot = (): AppView => this.view;

  private emit(): void {
    const s = this.score;
    this.view = {
      screen: this.screen,
      entries: this.entries,
      libraryTab: this.libraryTab,
      playlists: this.playlists,
      openPlaylist: this.openPlaylistId,
      scoreName: s?.name ?? null,
      unversioned: this.unversioned,
      savingVersion: this.savingVersion,
      pdf: s?.pdf !== undefined,
      musicTools: s?.pdf !== undefined && s.pdf.tools !== false,
      pageIndex: this.pageIndex,
      pageCount: s?.pages.length ?? 0,
      fullScreen: this.fullScreen,
      playlistNav: this.playlistNav(),
      lineButtons: s && !s.pdf && !this.fullScreen ? layout(s, this.pageIndex).systems.map((sys, line) => ({ line, x: sys.x0 - 7, y: (sys.top + sys.bottom) / 2 })) : [],
      toolKind: this.toolKind,
      penIndex: this.penIndex,
      eraserIndex: this.eraserIndex,
      canUndo: this.history.canUndo,
      canRedo: this.history.canRedo,
      zoomLabel: this.zoomLabel,
      dialog: this.dialog,
      notice: this.notice,
      auth: { state: this.auth.state, account: this.auth.account, problem: this.auth.problem },
      sync: this.sync?.view() ?? { connected: false, busy: false, failure: null, last: null, lastAt: null },
    };
    document.title = s ? `${s.name} · Enerscore` : 'Enerscore';
    for (const listener of this.listeners) listener();
  }

  // ---------------------------------------------------------------- start

  /** Connects the canvas once the page elements exist, and opens the last score or the list. */
  mount(): void {
    if (this.mounted) return;
    this.mounted = true;
    this.stage = new Stage({
      score: () => this.score,
      pageIndex: () => this.pageIndex,
      pdf: () => (this.score?.pdf && this.pdfPages?.file === this.score.pdf.file ? this.pdfPages.pages : null),
      tool: () =>
        this.toolKind === 'eraser'
          ? { kind: 'eraser', radius: ERASER_RADII[this.eraserIndex] }
          : this.toolKind === 'text'
            ? { kind: 'text' }
            : { kind: 'pen', width: PEN_WIDTHS[this.toolKind === 'line' ? this.penIndex : 1] },
      strokeDone: drawn => {
        if (this.toolKind === 'chord') return this.letterStroke(drawn);
        // The line tool keeps the stroke as drawn. The notes pen keeps only the shapes it reads.
        const command = this.toolKind === 'line' ? { type: 'addStroke' as const, page: this.pageIndex, stroke: drawn } : penStroke(this.score!, this.pageIndex, drawn);
        if (!command) return;
        this.history.exec(this.score!, command);
        this.changed();
      },
      eraseDone: (before, after) => {
        this.history.record({ type: 'erase', page: this.pageIndex, before: before.slice(), after: after.slice() });
        this.changed();
      },
      zoomLabelChanged: label => {
        if (label === this.zoomLabel) return;
        this.zoomLabel = label;
        this.emit();
      },
      noteTapped: (x, y, repeat) => this.noteTapped(x, y, repeat),
      canPickUp: (x, y) => this.pickable(x, y) !== null,
      pickUp: (x, y) => this.pickUp(x, y),
      grabChord: (x, y) => this.grabChord(x, y),
      dragPicked: (dx, dy) => this.dragPicked(dx, dy),
      dropPicked: () => this.dropPicked(),
      cancelPicked: () => this.cancelPicked(),
      swipePage: direction => this.showPage(this.pageIndex + (direction === 'next' ? 1 : -1)),
      textAt: (x, y) => textAt(this.score?.pages[this.pageIndex].texts, x, y, measureLine),
      textTapped: (x, y, at, double) => {
        if (at === null) this.startText(x, y);
        else if (double) this.editText(at);
      },
      dragText: (at, dx, dy) => this.dragText(at, dx, dy),
      dropText: () => this.dropText(),
      cancelTextDrag: () => this.cancelTextDrag(),
      closeText: () => this.closeText(),
      titleDoubleTapped: firstTapMarked => {
        if (this.score && firstTapMarked && this.note && this.history.discard(this.score, this.note.command)) {
          this.note = null;
          this.stage!.redrawInk();
          this.noteChange();
        }
        this.showRename(null);
      },
    });
    this.textField = new TextField(document.getElementById('page')!, {
      sizePicked: index => this.setTextSize(index),
      left: () => this.closeText(),
    });
    // Without this, iPad Safari scrolls or zooms the page under the pen.
    // When the browser leaves full screen by itself (Esc on a computer), the bars come back too.
    const leftBrowserFullScreen = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element };
      if (!doc.fullscreenElement && !doc.webkitFullscreenElement && this.fullScreen && this.askedBrowserFullScreen) this.exitFullScreen();
      this.askedBrowserFullScreen = !!(doc.fullscreenElement || doc.webkitFullscreenElement);
    };
    document.addEventListener('fullscreenchange', leftBrowserFullScreen);
    document.addEventListener('webkitfullscreenchange', leftBrowserFullScreen);
    // A button on the page keeps its tap, so iPad Safari still sends it a click.
    document.getElementById('stage')!.addEventListener(
      'touchstart',
      e => {
        if (!(e.target instanceof Element && e.target.closest('[data-no-ink]'))) e.preventDefault();
      },
      { passive: false },
    );
    this.updateIfReady = watchForUpdates(() => this.screen === 'library' && this.dialog === null);
    // The browser lets a page open a window only during a tap, so Google's script must be there before the tap.
    void loadGoogle().catch(() => {});
    // The Google access ends by time, with no event.
    window.setInterval(() => this.authChanged(), 60_000);
    // Ask the browser not to delete the scores when the device runs low on space.
    void navigator.storage?.persist?.().catch(() => {});
    void this.start();
  }

  private async start(): Promise<void> {
    let last: string | null = null;
    try {
      last = localStorage.getItem(OPEN_KEY);
    } catch {
      // Start on the list of scores.
    }
    const stored = last ? await loadScore(last) : null;
    if (last && stored) this.openScore(last, stored);
    else await this.showLibrary();
  }

  // ---------------------------------------------------------------- state changes

  private changed(): void {
    this.noteChange();
    this.emit();
  }

  /** The open score changed: write it soon, and it is no longer the version in Drive. */
  private noteChange(): void {
    this.edits++;
    this.unversioned = true;
    this.saver.schedule();
  }

  private authChanged(): void {
    this.sync?.authChanged();
    this.emit();
  }

  private storageFailed(): void {
    if (this.storageWarned) return;
    this.storageWarned = true;
    window.alert('The browser refused to store the score. Private browsing does not keep scores. Export the score to keep it.');
  }

  private remember(id: string | null): void {
    try {
      if (id) localStorage.setItem(OPEN_KEY, id);
      else localStorage.removeItem(OPEN_KEY);
    } catch {
      // Without this the app starts on the list of scores.
    }
  }

  /**
   * A tap places a filled head, or changes what is under it: a placed note, a beam, the
   * flags of a stem, the triplet of an arc, a sign or a rest.
   * Quick repeat taps on a new note are one undo step with it.
   */
  private noteTapped(x: number, y: number, repeat: boolean): void {
    const s = this.score;
    if (!s) return;
    const page = this.pageIndex;
    if (this.toolKind === 'line') {
      this.history.exec(s, penDot(page, x, y, PEN_WIDTHS[this.penIndex]));
      this.changed();
      return;
    }
    // A tap on a chord name opens the chord dialog, with the pen too.
    if (this.toolKind === 'chord' || findChordAt(s.pages[page].strokes, x, y)) return this.chordTapped(x, y);
    if (s.pdf && !nearStaff(s, page, x, y)) return;
    const prev = this.note;
    if (repeat && prev) {
      const taps = prev.taps + 1;
      const kind = kindForTaps(taps);
      // The note stays where the first tap placed it.
      const next: Command = { type: 'addStrokes', page, strokes: [...noteStrokes(kind, prev.x, prev.y), ...ledgerLines(s, page, prev.x, prev.y)] };
      if (this.history.replaceLast(s, prev.command, next)) {
        this.note = { ...prev, command: next, taps };
        this.changed();
        return;
      }
    }
    const strokes = s.pages[page].strokes;
    // A tap on a placed note, beam, stem, arc, sign or rest changes it. Notes come first: their
    // hit area is small. Beams come before stems, because a beam lies across the stem tips.
    const placed = findNoteAt(strokes, x, y);
    const beam = placed ? null : findBeamAt(strokes, x, y);
    const stem = placed || beam ? null : findStemAt(strokes, x, y);
    const arc = placed || beam || stem ? null : findArcAt(strokes, x, y);
    const symbol = placed || beam || stem || arc ? null : findSymbolAt(strokes, x, y);
    if (placed || beam || stem || arc || symbol) {
      const after = placed
        ? changeNote(strokes, placed)
        : beam
          ? changeBeams(strokes, beam)
          : stem
            ? changeFlags(strokes, stem)
            : arc
              ? toggleTriplet(strokes, arc)
              : this.changedSymbol(page, strokes, symbol!);
      this.history.exec(s, { type: 'change', page, before: strokes.slice(), after });
      this.note = null;
      this.changed();
      return;
    }
    // A new note sits exactly on the nearest line or space, with ledger lines above or below the stave.
    const pitchY = snapToStave(s, page, y);
    const command: Command = { type: 'addStrokes', page, strokes: [...noteStrokes('filled', x, pitchY), ...ledgerLines(s, page, x, pitchY)] };
    this.history.exec(s, command);
    this.note = { command, taps: 1, x, y: pitchY };
    this.changed();
  }

  /** The strokes with a tapped sign or rest changed to the next kind. A sign before a note stays seated before it, and a rest stays at its printed height. */
  private changedSymbol(page: number, strokes: Stroke[], symbol: PlacedSymbol): Stroke[] {
    const after = changeSymbol(strokes, symbol);
    const changed = placedSymbols(after).find(s => s.start === symbol.start);
    if (!changed) return after;
    if (!isRest(changed)) return seatSign(after, changed);
    const kind = changed.kind as RestKind;
    const out = after.slice();
    out.splice(changed.start, changed.count, ...restStrokes(kind, changed.x, restHeight(this.score!, page, kind, changed.y)));
    return out;
  }

  // ---------------------------------------------------------------- dragging a note or chord

  /** What a hold at (x, y) would pick up: with the pen a note, a stem tip or a chord name, with the chords tool a chord name. */
  private pickable(x: number, y: number): { note: NoteParts | null; tip: TipParts | null; rest: PlacedSymbol | null; places: number[] } | null {
    const s = this.score;
    if (!s || this.toolKind === 'eraser' || this.toolKind === 'line') return null;
    const strokes = s.pages[this.pageIndex].strokes;
    if (this.toolKind === 'pen') {
      const note = noteParts(strokes, s, this.pageIndex, x, y);
      if (note) return { note, tip: null, rest: null, places: note.moving };
      const tip = stemTipAt(strokes, x, y);
      if (tip) return { note: null, tip, rest: null, places: [] };
      // A rest or a loose sign moves as it is, like a chord name.
      const symbol = findSymbolAt(strokes, x, y);
      if (symbol) return { note: null, tip: null, rest: isRest(symbol) ? symbol : null, places: Array.from({ length: symbol.count }, (_, k) => symbol.start + k) };
    }
    const hit = findChordAt(strokes, x, y);
    if (!hit) return null;
    return { note: null, tip: null, rest: null, places: Array.from({ length: hit.chord.count }, (_, k) => hit.chord.start + k) };
  }

  private pickUp(x: number, y: number): boolean {
    const s = this.score;
    const what = this.pickable(x, y);
    if (!s || !what) return false;
    this.finishWriting();
    this.picked = { page: this.pageIndex, before: s.pages[this.pageIndex].strokes, ...what, dx: 0, dy: 0 };
    this.note = null;
    return true;
  }

  /** Picks up the chord whose box holds (x, y), with the pen or the chords tool. */
  private grabChord(x: number, y: number): boolean {
    const s = this.score;
    if (!s || (this.toolKind !== 'pen' && this.toolKind !== 'chord')) return false;
    const chord = chordBoxAt(s.pages[this.pageIndex].strokes, x, y);
    if (!chord) return false;
    this.finishWriting();
    // The chord may have moved in the list when a written letter was read just now.
    const now = chordBoxAt(s.pages[this.pageIndex].strokes, x, y);
    if (!now) return false;
    const places = Array.from({ length: now.count }, (_, k) => now.start + k);
    this.picked = { page: this.pageIndex, before: s.pages[this.pageIndex].strokes, note: null, tip: null, rest: null, places, dx: 0, dy: 0 };
    this.note = null;
    return true;
  }

  private dragPicked(dx: number, dy: number): void {
    const p = this.picked;
    if (!p || !this.score) return;
    p.dx = dx;
    p.dy = dy;
    this.score.pages[p.page].strokes = this.pickedStrokes(p);
  }

  /** The page's strokes with the picked thing moved: while it is dragged, or dropped. */
  private pickedStrokes(p: NonNullable<typeof this.picked>): Stroke[] {
    // A note shows where it will land while it moves, with the sign of that pitch.
    if (p.note) return dropNote(p.before, p.note, p.dx, p.dy, this.score!, p.page);
    if (p.tip) return moveStemTip(p.before, p.tip, p.dy);
    // A rest goes sideways with the pen and stays at its printed height on the stave under it.
    if (p.rest) return shiftStrokes(p.before, p.places, p.dx, restHeight(this.score!, p.page, p.rest.kind as RestKind, p.rest.y + p.dy) - p.rest.y);
    return shiftStrokes(p.before, p.places, p.dx, p.dy);
  }

  /** A note lands on the nearest line or space. A stem tip, a rest, a sign or a chord name lands where it is. One undo puts it back. */
  private dropPicked(): void {
    const p = this.picked;
    this.picked = null;
    const s = this.score;
    if (!p || !s) return;
    const after = this.pickedStrokes(p);
    s.pages[p.page].strokes = p.before;
    if ((p.tip ? Math.abs(p.dy) : Math.hypot(p.dx, p.dy)) < 0.3) return;
    this.history.exec(s, { type: 'change', page: p.page, before: p.before.slice(), after });
    this.changed();
  }

  private cancelPicked(): void {
    const p = this.picked;
    this.picked = null;
    if (p && this.score) this.score.pages[p.page].strokes = p.before;
  }

  // ---------------------------------------------------------------- typed text

  setTextTool(): void {
    this.finishWriting();
    this.toolKind = 'text';
    this.stage?.hideEraserCursor();
    this.emit();
  }

  /** Opens an empty text field at (x, y). Nothing is placed until a letter is typed. */
  private startText(x: number, y: number): void {
    const s = this.score;
    if (!s) return;
    const size = TEXT_SIZES[this.textSizeIndex];
    // The tap is the middle of the first line.
    const top = y - (size * TEXT_LINE) / 2;
    this.typing = { page: this.pageIndex, at: null, x, y: top, size, before: s.pages[this.pageIndex].texts ?? [] };
    this.textField?.open(x, top, size, '');
  }

  /** Opens the field on a placed text, to change it. */
  private editText(at: number): void {
    const s = this.score;
    const before = s?.pages[this.pageIndex].texts ?? [];
    const t = before[at];
    if (!s || !t) return;
    s.pages[this.pageIndex].texts = before.filter((_, i) => i !== at);
    this.typing = { page: this.pageIndex, at, x: t.x, y: t.y, size: t.size, before };
    this.stage?.redrawInk();
    this.textField?.open(t.x, t.y, t.size, t.text);
  }

  /** The size picked in the text field: for this text and the next ones. */
  private setTextSize(index: number): void {
    this.textSizeIndex = index;
    if (this.typing) this.typing.size = TEXT_SIZES[index];
    this.textField?.setSize(TEXT_SIZES[index]);
  }

  /**
   * Closes the text field. A text with letters is placed, or changed, as one undo step.
   * A new text with no letters leaves nothing, and a text whose letters were all
   * deleted is taken out. True when a field was open.
   */
  private closeText(): boolean {
    const t = this.typing;
    if (!t) return false;
    this.typing = null;
    const typed = this.textField?.text ?? '';
    this.textField?.close();
    const s = this.score;
    if (!s || !s.pages[t.page]) return true;
    const page = s.pages[t.page];
    const after = putText(page.texts ?? [], t.at, { x: t.x, y: t.y, size: t.size, text: typed });
    if (t.before.length) page.texts = t.before;
    else delete page.texts;
    if (JSON.stringify(after) !== JSON.stringify(t.before)) {
      this.history.exec(s, { type: 'texts', page: t.page, before: t.before.slice(), after });
      this.changed();
    }
    this.stage?.redrawInk();
    return true;
  }

  private dragText(at: number, dx: number, dy: number): void {
    const s = this.score;
    if (!s) return;
    this.textDrag ??= { page: this.pageIndex, before: s.pages[this.pageIndex].texts ?? [] };
    s.pages[this.textDrag.page].texts = moveText(this.textDrag.before, at, dx, dy);
  }

  /** A dragged text lands where it is. One undo puts it back. */
  private dropText(): void {
    const d = this.textDrag;
    this.textDrag = null;
    const s = this.score;
    if (!d || !s) return;
    const after = s.pages[d.page].texts ?? [];
    s.pages[d.page].texts = d.before;
    if (after === d.before) return;
    this.history.exec(s, { type: 'texts', page: d.page, before: d.before.slice(), after });
    this.changed();
  }

  private cancelTextDrag(): void {
    const d = this.textDrag;
    this.textDrag = null;
    if (d && this.score) this.score.pages[d.page].texts = d.before;
  }

  // ---------------------------------------------------------------- chords

  /** A stroke of a letter. Strokes that follow quickly and nearby belong to the same letter. */
  private letterStroke(drawn: Stroke): void {
    const s = this.score!;
    const page = this.pageIndex;
    const p = this.letter;
    if (p && (p.page !== page || !nearLetter(p.strokes, drawn))) this.finishWriting();
    const command: Command = { type: 'addStroke', page, stroke: drawn };
    this.history.exec(s, command);
    const pending = this.letter ?? { page, commands: [], strokes: [], timer: 0 };
    window.clearTimeout(pending.timer);
    pending.commands.push(command);
    pending.strokes.push(drawn);
    pending.timer = window.setTimeout(() => this.readLetterNow(), LETTER_PAUSE_MS);
    this.letter = pending;
    this.changed();
  }

  /** Finishes what is being written: the text in the text field, and the letter written with the chords tool. */
  private finishWriting(): void {
    this.closeText();
    this.readLetterNow();
  }

  /**
   * Reads what is being written, as one undo step. A flat, sharp or "m" just right of a
   * chord changes that chord. A letter A to G becomes a typed chord. A letter followed
   * quickly by a mark becomes a chord with the mark.
   */
  private readLetterNow(): void {
    const p = this.letter;
    if (!p) return;
    window.clearTimeout(p.timer);
    this.letter = null;
    const s = this.score;
    if (!s) return;
    const pending = new Set(p.strokes);
    const base = s.pages[p.page].strokes.filter(st => !pending.has(st));
    const next = this.readWriting(base, p.strokes);
    if (!next) return;
    if (this.history.replaceLastMany(s, p.commands, { type: 'change', page: p.page, before: base, after: next })) {
      this.stage?.redrawInk();
      this.changed();
    }
  }

  /** The page's strokes (without the written ones) after the written strokes are read, or null when they read as nothing. */
  private readWriting(base: Stroke[], written: Stroke[]): Stroke[] | null {
    const marked = applyChordMark(base, written);
    if (marked) return marked.after;
    const chordOf = (k: number) => {
      const read = readLetter(written.slice(0, k));
      return read && [...base, ...chordStrokes({ root: read.root, suffix: '' }, read.x, read.baseline)];
    };
    // A letter and a mark come first: a letter and an "m" together can look like one letter.
    for (let k = written.length - 1; k >= 1; k--) {
      const withChord = chordOf(k);
      const rest = withChord && applyChordMark(withChord, written.slice(k));
      if (rest) return rest.after;
    }
    return chordOf(written.length);
  }

  /** A tap on a chord opens the chord dialog. */
  private chordTapped(x: number, y: number): void {
    this.finishWriting();
    const hit = findChordAt(this.score!.pages[this.pageIndex].strokes, x, y);
    if (hit) this.openDialog({ kind: 'chordVariations', page: this.pageIndex, chord: hit.chord, commands: [] });
  }

  /** The letter in the chord dialog. The dialog stays open. */
  setChordRoot(root: Root): void {
    this.changeChordInMenu(chord => (chord.root === root ? null : strokes => setRoot(strokes, chord, root)));
  }

  /** The choice in the variations menu. It closes the menu and keeps the changes made in it. */
  setChordVariation(suffix: string): void {
    const d = this.dialog;
    const s = this.score;
    this.closeDialog();
    if (!s || d?.kind !== 'chordVariations') return;
    const strokes = s.pages[d.page].strokes;
    const chord = placedChords(strokes).find(c => c.start === d.chord.start && c.root === d.chord.root);
    if (!chord || chord.suffix === suffix) return this.joinChordChanges(d.commands);
    const command: Command = { type: 'change', page: d.page, before: strokes.slice(), after: setSuffix(strokes, chord, suffix) };
    this.history.exec(s, command);
    this.joinChordChanges([...d.commands, command]);
    // The canvas draws again by itself only after pen input. This change comes from the menu.
    this.stage?.redrawInk();
    this.changed();
  }

  /** OK in the variations menu: it keeps the changes made in it. */
  confirmChordMenu(): void {
    const d = this.dialog;
    this.closeDialog();
    if (d?.kind === 'chordVariations') this.joinChordChanges(d.commands);
  }

  /** Cancel in the variations menu, or a tap outside it: the chord goes back to how it was when the menu opened. */
  cancelChordMenu(): void {
    const d = this.dialog;
    const s = this.score;
    this.closeDialog();
    if (!s || d?.kind !== 'chordVariations' || d.commands.length === 0) return;
    for (const c of [...d.commands].reverse()) this.history.discard(s, c);
    this.stage?.redrawInk();
    this.changed();
  }

  /** The changes made in one visit to the variations menu become one action, so that one undo removes them. */
  private joinChordChanges(commands: Command[]): void {
    if (commands.length < 2 || commands.some(c => c.type !== 'change')) return;
    const [first, last] = [commands[0], commands.at(-1)!] as Extract<Command, { type: 'change' }>[];
    this.history.replaceLastMany(this.score!, commands, { type: 'change', page: first.page, before: first.before, after: last.after });
  }

  /** The flat or sharp in the variations menu. The menu stays open, so a variation can follow. */
  setChordAccidental(accidental: Accidental): void {
    this.changeChordInMenu(chord => ((chord.accidental ?? '') === accidental ? null : strokes => setAccidental(strokes, chord, accidental)));
  }

  /** The bass note of a slash chord in the variations menu, or none. The menu stays open. */
  setChordBass(bass: Bass | null): void {
    this.changeChordInMenu(chord =>
      (chord.bass?.root ?? null) === (bass?.root ?? null) && (chord.bass?.accidental ?? '') === (bass?.accidental ?? '') ? null : strokes => setBass(strokes, chord, bass),
    );
  }

  /** A change from the variations menu that keeps it open, with the changed chord in it. */
  private changeChordInMenu(change: (chord: PlacedChord) => ((strokes: Stroke[]) => Stroke[]) | null): void {
    const d = this.dialog;
    const s = this.score;
    if (!s || d?.kind !== 'chordVariations') return;
    const strokes = s.pages[d.page].strokes;
    const chord = placedChords(strokes).find(c => c.start === d.chord.start && c.root === d.chord.root);
    const apply = chord && change(chord);
    if (!chord || !apply) return;
    const after = apply(strokes);
    const command: Command = { type: 'change', page: d.page, before: strokes.slice(), after };
    this.history.exec(s, command);
    const changed = placedChords(after).find(c => c.start === chord.start);
    this.dialog = changed ? { ...d, chord: changed, commands: [...d.commands, command] } : null;
    this.stage?.redrawInk();
    this.changed();
  }

  // ---------------------------------------------------------------- line options

  openLineOptions(line: number): void {
    const s = this.score;
    if (!s) return;
    this.finishWriting();
    const options = s.pages[this.pageIndex].lines?.[line] ?? {};
    this.openDialog({ kind: 'lineOptions', page: this.pageIndex, line, options, defaultBars: s.barsPerLine });
  }

  /** The line options menu's Save. One undo step. */
  saveLineOptions(options: LineOptions): void {
    const d = this.dialog;
    const s = this.score;
    this.closeDialog();
    if (!s || d?.kind !== 'lineOptions') return;
    const before = cleanLine(s.pages[d.page].lines?.[d.line]);
    const after = cleanLine({ ...options, bars: options.bars === s.barsPerLine ? undefined : options.bars });
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    this.history.exec(s, { type: 'lineOptions', page: d.page, line: d.line, before, after });
    // The staves layer changes, so the whole page draws again.
    this.stage?.redraw();
    this.changed();
  }

  // ---------------------------------------------------------------- transpose

  openTranspose(): void {
    if (!this.score || this.score.pdf) return;
    this.finishWriting();
    this.stage?.finishInput();
    this.openDialog({ kind: 'transpose', key: scoreKey(this.score), handDrawn: handDrawnStrokes(this.score) });
  }

  /** Transposes the whole score as one undo step. */
  transpose(iv: Interval): void {
    this.closeDialog();
    const s = this.score;
    if (!s || (iv.steps === 0 && iv.semitones === 0)) return;
    const before = s.pages;
    const done = transposeReport(s, iv);
    this.history.exec(s, { type: 'transpose', before, after: done.score.pages });
    this.stage?.redraw();
    const stayed = done.handDrawn > 0 ? ` ${handDrawnText(done.handDrawn)} did not move.` : '';
    this.showNotice(`Transposed to ${keyName(scoreKey(done.score))}.${stayed} Undo to go back.`);
    this.changed();
  }

  /** Shows a short line for a few seconds. */
  private showNotice(text: string): void {
    this.notice = text;
    window.clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(() => {
      this.notice = null;
      this.emit();
    }, NOTICE_MS);
  }

  // ---------------------------------------------------------------- full screen

  /** Hides the bars and shows the whole page; a swipe turns the page. The browser goes full screen where it can. */
  enterFullScreen(): void {
    if (!this.score || this.fullScreen) return;
    this.finishWriting();
    this.fullScreen = true;
    this.stage?.setReading(true);
    this.emit();
    const root = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    try {
      const asked = root.requestFullscreen ? root.requestFullscreen() : root.webkitRequestFullscreen?.();
      void Promise.resolve(asked).catch(() => {});
    } catch {
      // The browser has no full screen for pages (an iPhone, or the app on the Home Screen). The bars are hidden anyway.
    }
    // The stage is larger once the bars are gone.
    requestAnimationFrame(() => this.stage?.refit());
  }

  /** The open playlist and the place of the open score in it, while a score from a playlist is in full screen. */
  private playlistPlace() {
    if (!this.fullScreen || this.screen !== 'editor' || this.libraryTab !== 'playlists' || !this.currentId) return null;
    const list = this.playlists.find(p => p.id === this.openPlaylistId);
    const place = list ? placeInPlaylist(list, this.entries, this.currentId) : null;
    return list && place ? { list, place } : null;
  }

  private playlistNav(): AppView['playlistNav'] {
    const at = this.playlistPlace();
    if (!at) return null;
    return { prev: at.place.prev?.name ?? null, next: at.place.next?.name ?? null };
  }

  /** In full screen: moves through the page as a swipe does. */
  turn(direction: 'next' | 'prev'): void {
    this.stage?.turn(direction);
  }

  /** Opens the previous or next piece of the playlist, still in full screen. */
  async openPiece(direction: 'next' | 'prev'): Promise<void> {
    const at = this.playlistPlace();
    const target = direction === 'next' ? at?.place.next : at?.place.prev;
    if (!target) return;
    this.stage?.finishInput();
    this.finishWriting();
    await this.saver.flush();
    const stored = await loadScore(target.id);
    if (!stored) return this.showNotice('The browser cannot read this score.');
    this.openScore(target.id, stored);
    requestAnimationFrame(() => this.stage?.refit());
  }

  exitFullScreen(): void {
    if (!this.fullScreen) return;
    this.fullScreen = false;
    this.stage?.setReading(false);
    this.emit();
    const doc = document as Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };
    if (doc.fullscreenElement) void doc.exitFullscreen().catch(() => {});
    else if (doc.webkitFullscreenElement) doc.webkitExitFullscreen?.();
    requestAnimationFrame(() => this.stage?.refit());
  }

  setChordTool(): void {
    this.finishWriting();
    this.toolKind = 'chord';
    this.stage?.hideEraserCursor();
    this.emit();
  }

  private openScore(id: string, next: Score): void {
    this.finishWriting();
    this.note = null;
    // Chord names placed before in thin lines are drawn in bold, and the score is saved so.
    let bolder = false;
    for (const page of next.pages) {
      const strokes = boldChords(page.strokes);
      if (strokes !== page.strokes) [page.strokes, bolder] = [strokes, true];
    }
    this.score = next;
    this.currentId = id;
    this.unversioned = false;
    void hasUnversionedChanges(id).then(changed => {
      if (!changed || this.currentId !== id) return;
      this.unversioned = true;
      this.emit();
    }, () => {});
    this.pageIndex = 0;
    this.history.clear();
    this.remember(id);
    this.dialog = null;
    this.screen = 'editor';
    this.stage?.scrollToTop();
    this.stage?.refit();
    this.emit();
    if (next.pdf && this.pdfPages?.file !== next.pdf.file) void this.loadPdf(next.pdf.file);
    if (bolder) this.noteChange();
  }

  private closePdf(): void {
    this.pdfPages?.pages.destroy();
    this.pdfPages = null;
  }

  /** Reads the open score's PDF and draws its page; the page stays blank until then. */
  private async loadPdf(file: string): Promise<void> {
    this.closePdf();
    try {
      const data = await loadFile(file);
      if (!data) {
        // A score from another device comes before its PDF; the PDF follows with the sync.
        this.showNotice(this.sync.view().connected ? 'The PDF is on its way from Google Drive.' : 'The PDF of this score is not on this device. Sign in with Google to get it from Drive.');
        return;
      }
      const pages = await openPdf(data);
      if (this.score?.pdf?.file !== file) return pages.destroy();   // another score opened meanwhile
      this.pdfPages = { file, pages };
      this.stage?.redrawStaff();
      this.findStaffsSoon();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : 'This PDF cannot be read.');
    }
  }

  /**
   * Finds the staffs of the shown PDF page the first time it shows, and of the next page
   * ahead. They are stored with the score, so this runs once a page.
   */
  private findStaffsSoon(): void {
    const s = this.score;
    const pdf = this.pdfPages;
    if (!s?.pdf || !pdf || pdf.file !== s.pdf.file) return;
    for (const index of [this.pageIndex, this.pageIndex + 1]) {
      const key = `${pdf.file}:${index}`;
      if (index >= s.pages.length || s.pages[index].staves || this.staffsAsked.has(key)) continue;
      this.staffsAsked.add(key);
      this.staffQueue = this.staffQueue.then(async () => {
        if (this.score !== s) {
          this.staffsAsked.delete(key);   // closed meanwhile: ask again next time
          return;
        }
        try {
          s.pages[index].staves = await pdf.pages.findStaffs(index);
        } catch {
          s.pages[index].staves = [];   // a page that cannot be drawn has no staffs to use
        }
        if (this.score !== s) return;
        this.changed();
      });
    }
  }

  /** Turns the music tools of the open PDF on or off. It is a setting of the PDF, not an edit to undo. */
  setMusicTools(on: boolean): void {
    const s = this.score;
    if (!s?.pdf) return;
    this.stage?.finishInput();
    s.pdf = on ? { file: s.pdf.file } : { file: s.pdf.file, tools: false };
    this.showNotice(on ? 'Music tools on: notes and signs snap to the staffs found on this PDF.' : 'Music tools off: the pen draws plain ink.');
    this.changed();
  }

  /** Imports a PDF as a new item on the PDFs tab and opens it. */
  /** Imports the picked PDFs. One PDF opens; several go to the PDFs tab, with a report of any that were not imported. */
  async importPdf(): Promise<void> {
    const files = await pickFiles('.pdf,application/pdf');
    if (files.length === 1) return this.importOnePdf(files[0]);
    if (!files.length) return;
    let added = 0;
    const skipped: { name: string; reason: string }[] = [];
    for (const file of files) {
      try {
        const data = await file.arrayBuffer();
        const problem = checkPdf(data);
        if (problem) {
          skipped.push({ name: file.name, reason: problem });
          continue;
        }
        const pages = await openPdf(data);
        const count = pages.count;
        pages.destroy();
        await addPdf(pdfName(file.name), data, count);
        added++;
      } catch (err) {
        skipped.push({ name: file.name, reason: err instanceof Error && err.message ? err.message : 'The browser could not read it.' });
      }
    }
    this.libraryTab = 'pdfs';
    this.emit();
    await this.refreshLibrary();
    this.sync.request();
    if (skipped.length) window.alert(importReport(added, skipped));
    else this.showNotice(importReport(added, skipped));
  }

  private async importOnePdf(file: File): Promise<void> {
    try {
      const data = await file.arrayBuffer();
      const problem = checkPdf(data);
      if (problem) return window.alert(problem);
      const pages = await openPdf(data);
      const id = await addPdf(pdfName(file.name), data, pages.count);
      const score = await loadScore(id);
      if (!score?.pdf) throw new Error('The browser could not store the PDF.');
      this.closePdf();
      this.pdfPages = { file: score.pdf.file, pages };
      this.libraryTab = 'pdfs';
      this.openScore(id, score);
      this.stage?.redrawStaff();
      this.findStaffsSoon();
    } catch (err) {
      window.alert(`Could not import this PDF. ${err instanceof Error ? err.message : ''}`);
    }
  }

  // ---------------------------------------------------------------- editor

  showPage(index: number): void {
    if (!this.score) return;
    this.stage?.finishInput();
    this.finishWriting();
    const next = clamp(index, 0, this.score.pages.length - 1);
    if (next !== this.pageIndex) this.stage?.scrollToTop();   // a new page starts at its top
    this.pageIndex = next;
    this.stage?.redraw();   // page 1 has the title, and page numbers appear with page 2
    this.emit();
    this.findStaffsSoon();
  }

  /** The notes pen: it reads notes, stems, beams, arcs, signs and rests, and draws nothing else. */
  setPen(): void {
    this.finishWriting();
    this.toolKind = 'pen';
    this.stage?.hideEraserCursor();
    this.emit();
  }

  /** The line tool: it draws freely, at one of the line widths, and reads no shapes. */
  setLineTool(index = this.penIndex): void {
    this.finishWriting();
    this.toolKind = 'line';
    this.penIndex = index;
    this.stage?.hideEraserCursor();
    this.emit();
  }

  setEraser(index = this.eraserIndex): void {
    this.finishWriting();
    this.toolKind = 'eraser';
    this.eraserIndex = index;
    this.emit();
  }

  nextZoom(): void {
    this.stage?.nextZoom();
  }

  undo(): void {
    if (!this.score) return;
    this.stage?.finishInput();
    this.finishWriting();
    const command = this.history.undo(this.score);
    if (!command) return;
    this.changed();
    this.showPage(pageToShow(command, this.score, this.pageIndex, 'undo'));
  }

  redo(): void {
    if (!this.score) return;
    this.stage?.finishInput();
    this.finishWriting();
    const command = this.history.redo(this.score);
    if (!command) return;
    this.changed();
    this.showPage(pageToShow(command, this.score, this.pageIndex, 'redo'));
  }

  addPage(): void {
    if (!this.score || this.score.pdf) return;   // a PDF's pages are its own
    this.stage?.finishInput();
    this.history.exec(this.score, { type: 'addPage' });
    this.changed();
    this.showPage(this.score.pages.length - 1);
  }

  /** Asks first, because the page and everything on it go. Undo puts it back. */
  askRemovePage(): void {
    if (this.score && !this.score.pdf && this.score.pages.length > 1) this.openDialog({ kind: 'removePage' });
  }

  removePage(): void {
    const s = this.score;
    this.closeDialog();
    if (!s || s.pages.length < 2) return;
    this.stage?.finishInput();
    const command: Command = { type: 'removePage', page: this.pageIndex, removed: s.pages[this.pageIndex] };
    this.history.exec(s, command);
    this.note = null;
    this.changed();
    this.showPage(pageToShow(command, s, this.pageIndex));
  }

  // ---------------------------------------------------------------- list of scores

  private async refreshLibrary(): Promise<void> {
    try {
      this.entries = await listScores();
      this.playlists = await listPlaylists();
    } catch {
      this.entries = [];
      this.playlists = [];
      this.storageFailed();
    }
    if (this.openPlaylistId && !this.playlists.some(p => p.id === this.openPlaylistId)) this.openPlaylistId = null;
    this.emit();
  }

  // ---------------------------------------------------------------- playlists

  setLibraryTab(tab: LibraryTab): void {
    this.libraryTab = tab;
    this.emit();
  }

  /** Shows a playlist on the Playlists tab, or the list of playlists for null. */
  showPlaylist(id: string | null): void {
    this.libraryTab = 'playlists';
    this.openPlaylistId = id;
    this.emit();
  }

  /** Writes a changed playlist and shows it at once; the list is read again after the write. */
  private async storePlaylist(list: Playlist): Promise<void> {
    this.playlists = this.playlists.map(p => (p.id === list.id ? list : p));
    this.emit();
    try {
      await savePlaylist(list);
    } catch {
      this.storageFailed();
    }
    await this.refreshLibrary();
    this.sync.request(2000);
  }

  /** Names a new playlist or renames one, from the name dialog. */
  async namePlaylist(name: string): Promise<void> {
    if (this.dialog?.kind !== 'playlistName') return;
    const { playlist, scoreId } = this.dialog;
    this.closeDialog();
    if (playlist) {
      if (name !== playlist.name) await this.storePlaylist({ ...playlist, name, updatedAt: Date.now() });
      return;
    }
    try {
      await addPlaylist(name, scoreId ? [scoreId] : []);
    } catch {
      this.storageFailed();
    }
    await this.refreshLibrary();
    this.sync.request(2000);
  }

  async deletePlaylist(list: Playlist): Promise<void> {
    this.closeDialog();
    if (!window.confirm(`Delete the playlist "${list.name}"? Its scores stay in your scores.`)) return;
    await deletePlaylist(list.id);
    if (this.openPlaylistId === list.id) this.openPlaylistId = null;
    await this.refreshLibrary();
    this.sync.request(2000);
  }

  /** Puts the score in the playlist, at its end, or takes it out. */
  async setInPlaylist(listId: string, scoreId: string, member: boolean): Promise<void> {
    const list = this.playlists.find(p => p.id === listId);
    if (list) await this.storePlaylist(withScore(list, scoreId, member));
  }

  /** Adds the scores to the end of the playlist, in the order they were picked. */
  async addToPlaylist(listId: string, scoreIds: string[]): Promise<void> {
    this.closeDialog();
    const list = this.playlists.find(p => p.id === listId);
    if (list && scoreIds.length) await this.storePlaylist(withScores(list, scoreIds));
  }

  /** Moves a score inside a playlist, from one place to another. */
  async movePlaylistItem(listId: string, from: number, to: number): Promise<void> {
    const list = this.playlists.find(p => p.id === listId);
    if (!list || from === to) return;
    // The places are those of the shown items; a deleted score is not shown.
    const shown = list.scoreIds.filter(id => this.entries.some(e => e.id === id));
    await this.storePlaylist({ ...list, scoreIds: moveItem(shown, from, to), updatedAt: Date.now() });
  }

  /** Closes the open score and shows the list of scores. */
  async showLibrary(): Promise<void> {
    this.exitFullScreen();
    this.stage?.finishInput();
    this.finishWriting();
    await this.saver.flush();
    this.score = null;
    this.currentId = null;
    this.closePdf();
    this.history.clear();
    this.remember(null);
    this.stage?.refit();
    this.screen = 'library';
    this.emit();
    await this.refreshLibrary();
    this.updateIfReady();
    this.sync.request();
  }

  async openEntry(id: string): Promise<void> {
    const stored = await loadScore(id);
    if (stored) this.openScore(id, stored);
    else window.alert('The browser cannot read this score.');
  }

  /** Adds a score to the library and opens it. */
  private async addAndOpen(next: Score, exported: boolean): Promise<void> {
    try {
      const id = await addScore(next);
      if (exported) await markExported(id);
      this.openScore(id, next);
    } catch {
      this.storageFailed();
    }
  }

  createScore(name: string, arrangement: Arrangement, barsPerLine: number, key = 0): void {
    const score = createScore(name, arrangement, barsPerLine);
    // The key goes on every line; a page added later takes the key of the last line.
    if (key) score.pages[0].lines = layout(score, 0).systems.map(() => ({ key }));
    void this.addAndOpen(score, false);
  }

  async importFile(): Promise<void> {
    try {
      const picked = await pickScoreFile();
      if (!picked?.scores.length) return;
      // The file is a copy outside the browser, so each score starts as exported.
      if (picked.pdfData) {
        // A score file of a PDF carries the PDF: it is stored again and goes on the PDFs tab.
        const score = picked.scores[0];
        const id = await addScoreWithPdf(score, picked.pdfData.slice().buffer);
        await markExported(id);
        this.libraryTab = 'pdfs';
        this.openScore(id, (await loadScore(id))!);
        return;
      }
      if (!picked.playlist) {
        for (const extra of picked.scores.slice(1)) await markExported(await addScore(extra));
        return await this.addAndOpen(picked.scores[0], true);
      }
      // A playlist's songs go to a new playlist in their order, and the playlist shows.
      const ids: string[] = [];
      for (const s of picked.scores) {
        const id = await addScore(s);
        await markExported(id);
        ids.push(id);
      }
      const list = await addPlaylist(picked.playlist, ids);
      await this.refreshLibrary();
      this.showPlaylist(list.id);
      this.sync.request();
    } catch (err) {
      window.alert(`Could not open this file. ${err instanceof Error ? err.message : ''}`);
    }
  }

  private async exportFile(id: string, s: Score): Promise<void> {
    let pdfData: Uint8Array | undefined;
    if (s.pdf) {
      const data = await loadFile(s.pdf.file);
      if (!data) return window.alert('The PDF of this score is missing from this browser.');
      pdfData = new Uint8Array(data);
    }
    const blob = new Blob([serializeScore(s, pdfData)], { type: 'application/json' });
    if ((await deliver(blob, fileName(s), this.deliverEnv)) === 'cancelled') return;
    // The browser does not report whether the user kept the file.
    await markExported(id);
    if (this.screen === 'library') await this.refreshLibrary();
  }

  /** Uploads the open score and tells Drive to keep that version. */
  async saveOpenVersion(): Promise<void> {
    if (!this.score || !this.currentId || this.savingVersion) return;
    const id = this.currentId;
    this.stage?.finishInput();
    await this.saver.flush();
    const edits = this.edits;
    this.savingVersion = true;
    this.showNotice('Saving a version in Google Drive…');
    this.emit();
    const result = await this.sync.saveVersion(id);
    this.savingVersion = false;
    // A change during the save is not in the kept version.
    if (result.saved && this.currentId === id && this.edits === edits) this.unversioned = false;
    this.showNotice(result.message);
    this.emit();
  }

  async exportOpenScore(): Promise<void> {
    if (!this.score || !this.currentId) return;
    this.stage?.finishInput();
    await this.saver.flush();
    await this.exportFile(this.currentId, this.score);
  }

  async exportPdf(paper: Paper): Promise<void> {
    if (this.dialog?.kind !== 'pdf') return;
    const s = this.dialog.score;
    this.stage?.finishInput();
    this.closeDialog();
    try {
      // The PDF library is large and loads on first use.
      const { buildPdf } = await import('../pdf');
      const backgrounds = s.pdf ? await this.pdfBackgrounds(s) : undefined;
      if (s.pdf && !backgrounds) return;
      await deliver(buildPdf(s, paper, { backgrounds: backgrounds ?? undefined }).output('blob'), fileName(s, 'pdf'), this.deliverEnv);
    } catch (err) {
      window.alert(`Could not make the PDF. ${err instanceof Error ? err.message : ''}`);
    }
  }

  /** Pictures of the pages of a score made from a PDF, for its exported PDF; null after telling the user why not. */
  private async pdfBackgrounds(s: Score): Promise<{ jpeg: string; box: { x: number; y: number; w: number; h: number } }[] | null> {
    const data = await loadFile(s.pdf!.file);
    if (!data) {
      window.alert('The PDF of this score is missing from this browser.');
      return null;
    }
    const pages = await openPdf(data);
    try {
      const out = [];
      // 8 pixels per mm is about 200 dpi: sharp in print, about 0.5 MB a page.
      for (let i = 0; i < Math.min(pages.count, s.pages.length); i++) out.push(await pages.jpeg(i, 8));
      return out;
    } finally {
      pages.destroy();
    }
  }

  async rowAction(action: RowAction, entry: Entry): Promise<void> {
    this.closeDialog();
    if (action === 'open') return this.openEntry(entry.id);
    if (action === 'rename') return this.showRename(entry);
    if (action === 'playlists') return this.openDialog({ kind: 'scorePlaylists', entry });
    if (action === 'removeFromPlaylist') {
      if (this.openPlaylistId) await this.setInPlaylist(this.openPlaylistId, entry.id, false);
      return;
    }
    if (action === 'saveVersion') {
      this.showNotice('Saving a version in Google Drive…');
      this.emit();
      this.showNotice((await this.sync.saveVersion(entry.id)).message);
      this.emit();
      return;
    }
    if (action === 'duplicate') {
      await duplicateScore(entry.id);
    } else if (action === 'delete') {
      const drive = entry.sync ? ' The next sync moves its Google Drive file to the Drive trash.' : '';
      if (!window.confirm(`Delete "${entry.name}"? This cannot be undone here.${drive}`)) return;
      await deleteScore(entry.id);
      this.sync.request();
    } else {
      const stored = await loadScore(entry.id);
      if (!stored) return window.alert('The browser cannot read this score.');
      if (action === 'pdf') return this.openDialog({ kind: 'pdf', score: stored });
      return this.exportFile(entry.id, stored);
    }
    await this.refreshLibrary();
  }

  // ---------------------------------------------------------------- dialogs

  openDialog(dialog: Dialog): void {
    this.dialog = dialog;
    this.emit();
  }

  closeDialog(): void {
    if (!this.dialog) return;
    this.dialog = null;
    this.emit();
    this.updateIfReady();
  }

  /** Renames a score on the list, or the open score when there is no entry. */
  showRename(entry: Entry | null): void {
    if (!entry && !this.score) return;
    this.stage?.finishInput();
    this.openDialog({ kind: 'rename', entry });
  }

  rename(name: string): void {
    if (this.dialog?.kind !== 'rename') return;
    const { entry } = this.dialog;
    this.closeDialog();
    if (entry) {
      if (name !== entry.name) void renameScore(entry.id, name).then(() => this.refreshLibrary());
      return;
    }
    if (!this.score || name === this.score.name) return;
    this.history.exec(this.score, { type: 'rename', before: this.score.name, after: name });
    this.changed();
    this.stage?.redrawStaff();
  }

  // ---------------------------------------------------------------- Google

  connectGoogle(): void {
    void this.auth.connect();
  }

  signOut(): void {
    this.auth.signOut();
  }

  syncNow(): void {
    this.sync.request();
  }

  // ---------------------------------------------------------------- browser events

  /** The page became hidden. iPad Safari may stop the page now, with no unload event. */
  hidden(): void {
    this.stage?.finishInput();
    void this.saver.flush();
  }

  visible(): void {
    this.authChanged();
    this.sync.request();
  }

  /** Desktop keyboard shortcuts. */
  key(e: KeyboardEvent): void {
    if (isField(e.target)) return;
    if (this.dialog) {
      if (e.key === 'Escape') this.closeDialog();
      return;
    }
    if (this.screen !== 'editor') return;
    if (this.fullScreen && e.key === 'Escape') return this.exitFullScreen();
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();
    if (mod && key === 'z') {
      e.preventDefault();
      if (e.shiftKey) this.redo();
      else this.undo();
    } else if (mod && key === 'y') {
      e.preventDefault();
      this.redo();
    } else if (mod && key === 's') {
      e.preventDefault();
      void this.exportOpenScore();
    } else if (!mod && (e.key === 'ArrowLeft' || e.key === 'PageUp')) {
      this.showPage(this.pageIndex - 1);
    } else if (!mod && (e.key === 'ArrowRight' || e.key === 'PageDown')) {
      this.showPage(this.pageIndex + 1);
    }
  }
}

/** True when a new stroke is close enough to the letter's strokes to be part of the same letter. */
function nearLetter(letter: Stroke[], stroke: Stroke): boolean {
  const box = (ss: Stroke[]) => {
    const p = ss.flatMap(t => t.points);
    const xs = p.filter((_, i) => i % 2 === 0);
    const ys = p.filter((_, i) => i % 2 === 1);
    return { l: Math.min(...xs), r: Math.max(...xs), t: Math.min(...ys), b: Math.max(...ys) };
  };
  const a = box(letter);
  const b = box([stroke]);
  const gap = Math.max(a.l - b.r, b.l - a.r, a.t - b.b, b.t - a.b, 0);
  return gap <= 0.6 * Math.max(a.r - a.l, a.b - a.t, 3);
}
