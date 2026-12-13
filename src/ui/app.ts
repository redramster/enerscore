import { Autosaver } from '../autosave';
import { History, pageToShow } from '../history';
import { addScore, deleteScore, duplicateScore, listScores, loadScore, markExported, renameScore, saveScore, type Entry } from '../library';
import { createScore, DEFAULT_BARS, fileName, MAX_BARS, MIN_BARS, PEN_WIDTHS, serializeScore, type Arrangement, type Score } from '../model';
import type { Paper } from '../pdf';
import { deliver, type DeliverEnv } from '../share';
import { downloadBlob, pickScoreFile } from '../storage/web';
import { clamp } from '../util';
import { initAccount } from './account';
import { $, anyOverlayOpen, closeOverlay, openOverlay } from './dom';
import { renderLibrary } from './library';
import { initQrDialog } from './qr';
import { Stage, type Tool } from './stage';
import { initSync } from './sync';
import { watchForUpdates } from './update';

/** The id of the open score, so a reload of the page returns to it. */
const OPEN_KEY = 'enerscore.open';

/** The app shell: the list of scores, the open score, the toolbar, the menu and the dialogs. */
export function startApp(): void {
  let score: Score | null = null;
  /** The id of the open score in the library. */
  let currentId: string | null = null;
  let pageIndex = 0;
  let toolKind: Tool['kind'] = 'pen';
  let penIndex = 1;
  const history = new History();
  const saver = new Autosaver(
    () => (score && currentId ? { id: currentId, score } : null),
    async open => {
      await saveScore(open.id, open.score);
      // A short wait, so that a series of strokes is one upload.
      sync.request(4000);
    },
    1000,
    storageFailed,
  );

  const stage = new Stage({
    score: () => score,
    pageIndex: () => pageIndex,
    tool: () => (toolKind === 'pen' ? { kind: 'pen', width: PEN_WIDTHS[penIndex] } : { kind: 'eraser' }),
    strokeDone: stroke => {
      history.exec(score!, { type: 'addStroke', page: pageIndex, stroke });
      changed();
    },
    eraseDone: (before, after) => {
      history.record({ type: 'erase', page: pageIndex, before: before.slice(), after: after.slice() });
      changed();
    },
    zoomLabelChanged: label => {
      $('zoomBtn').textContent = label;
    },
    titleDoubleTapped: firstTapStroke => {
      if (score && firstTapStroke && history.discard(score, firstTapStroke)) {
        stage.redrawInk();
        saver.schedule();
        refreshUI();
      }
      showRenameDialog();
    },
  });

  // ---------------------------------------------------------------- state changes

  function changed(): void {
    saver.schedule();
    refreshUI();
  }

  let storageWarned = false;
  function storageFailed(): void {
    if (storageWarned) return;
    storageWarned = true;
    window.alert('The browser refused to store the score. Private browsing does not keep scores. Export the score to keep it.');
  }

  function remember(id: string | null): void {
    try {
      if (id) localStorage.setItem(OPEN_KEY, id);
      else localStorage.removeItem(OPEN_KEY);
    } catch {
      // Without this the app starts on the list of scores.
    }
  }

  function openScore(id: string, next: Score): void {
    score = next;
    currentId = id;
    pageIndex = 0;
    history.clear();
    remember(id);
    closeOverlay('newDlg');
    $('library').classList.remove('open');
    stage.scrollToTop();
    stage.refit();
    refreshUI();
  }

  function showPage(index: number): void {
    if (!score) return;
    stage.finishInput();
    const next = clamp(index, 0, score.pages.length - 1);
    if (next !== pageIndex) stage.scrollToTop();   // a new page starts at its top
    pageIndex = next;
    stage.redraw();   // page 1 has the title, and page numbers appear with page 2
    refreshUI();
  }

  function refreshUI(): void {
    const has = score !== null;
    $('scoreName').textContent = score ? score.name : 'Enerscore';
    $('pageInfo').textContent = score ? `${pageIndex + 1} / ${score.pages.length}` : '';
    $<HTMLButtonElement>('prevBtn').disabled = !has || pageIndex === 0;
    $<HTMLButtonElement>('nextBtn').disabled = !score || pageIndex >= score.pages.length - 1;
    $<HTMLButtonElement>('addPageBtn').disabled = !has;
    $<HTMLButtonElement>('undoBtn').disabled = !history.canUndo;
    $<HTMLButtonElement>('redoBtn').disabled = !history.canRedo;
    $<HTMLButtonElement>('mExport').disabled = !has;
    $<HTMLButtonElement>('mPdf').disabled = !has;
    $<HTMLButtonElement>('mRename').disabled = !has;
    $<HTMLButtonElement>('zoomBtn').disabled = !has;
    $<HTMLButtonElement>('eraserBtn').disabled = !has;
    document.querySelectorAll<HTMLButtonElement>('[data-pen]').forEach(b => {
      b.classList.toggle('active', toolKind === 'pen' && Number(b.dataset.pen) === penIndex);
      b.disabled = !has;
    });
    $('eraserBtn').classList.toggle('active', toolKind === 'eraser');
    $('ink').classList.toggle('erasing', toolKind === 'eraser');
    if (toolKind !== 'eraser') stage.hideEraserCursor();
    document.title = score ? `${score.name} · Enerscore` : 'Enerscore';
  }

  // ---------------------------------------------------------------- undo, redo, pages

  function undo(): void {
    if (!score) return;
    stage.finishInput();
    const command = history.undo(score);
    if (!command) return;
    changed();
    showPage(pageToShow(command, score, pageIndex, 'undo'));
  }

  function redo(): void {
    if (!score) return;
    stage.finishInput();
    const command = history.redo(score);
    if (!command) return;
    changed();
    showPage(pageToShow(command, score, pageIndex, 'redo'));
  }

  function addPage(): void {
    if (!score) return;
    stage.finishInput();
    history.exec(score, { type: 'addPage' });
    changed();
    showPage(score.pages.length - 1);
  }

  // ---------------------------------------------------------------- files

  const deliverEnv: DeliverEnv = {
    touch: navigator.maxTouchPoints > 0,
    canShare: file => typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] }),
    share: file => navigator.share({ files: [file] }),
    download: downloadBlob,
  };
  /** The score of the open action sheet on the list of scores. */
  let rowEntry: Entry | null = null;
  /** The score that the rename dialog changes. null: the open score. */
  let renameEntry: Entry | null = null;
  /** The score that the PDF dialog exports. */
  let pdfScore: Score | null = null;

  const libraryOpen = () => $('library').classList.contains('open');
  // The account line draws itself before the sync exists.
  let syncReady: ReturnType<typeof initSync> | null = null;
  const auth = initAccount(() => syncReady?.authChanged());
  const sync = initSync(auth, {
    openId: () => currentId,
    changed: () => {
      if (libraryOpen()) void refreshLibrary();
    },
  });
  syncReady = sync;
  sync.authChanged();
  const updateIfReady = watchForUpdates(() => libraryOpen() && !anyOverlayOpen());

  async function refreshLibrary(): Promise<void> {
    try {
      renderLibrary(await listScores(), {
        open: entry => void openEntry(entry.id),
        more: entry => {
          rowEntry = entry;
          $('rowTitle').textContent = entry.name;
          openOverlay('rowDlg');
        },
      }, auth.account !== null);
    } catch {
      renderLibrary([], { open: () => {}, more: () => {} }, false);
      storageFailed();
    }
  }

  /** Closes the open score and shows the list of scores. */
  async function showLibrary(): Promise<void> {
    stage.finishInput();
    await saver.flush();
    score = null;
    currentId = null;
    history.clear();
    remember(null);
    stage.refit();
    refreshUI();
    $('library').classList.add('open');
    await refreshLibrary();
    updateIfReady();
    sync.request();
  }

  async function openEntry(id: string): Promise<void> {
    const stored = await loadScore(id);
    if (stored) openScore(id, stored);
    else window.alert('The browser cannot read this score.');
  }

  /** Adds a score to the library and opens it. */
  async function addAndOpen(next: Score, exported: boolean): Promise<void> {
    try {
      const id = await addScore(next);
      if (exported) await markExported(id);
      openScore(id, next);
    } catch {
      storageFailed();
    }
  }

  async function importFile(): Promise<void> {
    try {
      const picked = await pickScoreFile();
      // The file is a copy outside the browser, so the score starts as exported.
      if (picked) await addAndOpen(picked, true);
    } catch (err) {
      window.alert(`Could not open this file. ${err instanceof Error ? err.message : ''}`);
    }
  }

  async function exportFile(id: string, s: Score): Promise<void> {
    const blob = new Blob([serializeScore(s)], { type: 'application/json' });
    if ((await deliver(blob, fileName(s), deliverEnv)) === 'cancelled') return;
    // The browser does not report whether the user kept the file.
    await markExported(id);
    if (libraryOpen()) await refreshLibrary();
  }

  async function exportOpenScore(): Promise<void> {
    if (!score || !currentId) return;
    stage.finishInput();
    await saver.flush();
    await exportFile(currentId, score);
  }

  function showPdfDialog(s: Score): void {
    pdfScore = s;
    openOverlay('pdfDlg');
  }

  async function exportPdf(paper: Paper): Promise<void> {
    const s = pdfScore;
    if (!s) return;
    stage.finishInput();
    closeOverlay('pdfDlg');
    try {
      // The PDF library is large and loads on first use.
      const { buildPdf } = await import('../pdf');
      await deliver(buildPdf(s, paper).output('blob'), fileName(s, 'pdf'), deliverEnv);
    } catch (err) {
      window.alert(`Could not make the PDF. ${err instanceof Error ? err.message : ''}`);
    }
  }

  async function rowAction(action: string, entry: Entry): Promise<void> {
    if (action === 'open') return openEntry(entry.id);
    if (action === 'rename') return showRenameDialog(entry);
    if (action === 'duplicate') {
      await duplicateScore(entry.id);
    } else if (action === 'delete') {
      const drive = entry.sync ? ' The next sync moves its Google Drive file to the Drive trash.' : '';
      if (!window.confirm(`Delete "${entry.name}"? This cannot be undone here.${drive}`)) return;
      await deleteScore(entry.id);
      sync.request();
    } else {
      const stored = await loadScore(entry.id);
      if (!stored) return window.alert('The browser cannot read this score.');
      if (action === 'pdf') return showPdfDialog(stored);
      return exportFile(entry.id, stored);
    }
    await refreshLibrary();
  }

  document.querySelectorAll<HTMLButtonElement>('[data-row]').forEach(b =>
    b.addEventListener('click', () => {
      closeOverlay('rowDlg');
      if (rowEntry) void rowAction(b.dataset.row!, rowEntry);
    }),
  );
  $('rowCancel').addEventListener('click', () => closeOverlay('rowDlg'));
  $('rowDlg').addEventListener('pointerdown', e => {
    if (e.target === $('rowDlg')) closeOverlay('rowDlg');
  });
  $('libNew').addEventListener('click', showNewDialog);
  $('libImport').addEventListener('click', () => void importFile());

  // ---------------------------------------------------------------- toolbar and menu

  document.querySelectorAll<HTMLButtonElement>('[data-pen]').forEach(b =>
    b.addEventListener('click', () => {
      toolKind = 'pen';
      penIndex = Number(b.dataset.pen);
      refreshUI();
    }),
  );
  $('eraserBtn').addEventListener('click', () => {
    toolKind = 'eraser';
    refreshUI();
  });
  $('undoBtn').addEventListener('click', undo);
  $('redoBtn').addEventListener('click', redo);
  $('prevBtn').addEventListener('click', () => showPage(pageIndex - 1));
  $('nextBtn').addEventListener('click', () => showPage(pageIndex + 1));
  $('addPageBtn').addEventListener('click', addPage);
  $('zoomBtn').addEventListener('click', () => stage.nextPreset());

  const menu = $('menu');
  $('menuBtn').addEventListener('click', e => {
    e.stopPropagation();
    menu.classList.toggle('open');
  });
  document.addEventListener(
    'pointerdown',
    e => {
      if (menu.classList.contains('open') && !(e.target as Element).closest('#menu, #menuBtn')) menu.classList.remove('open');
    },
    true,
  );
  const menuAction = (id: string, action: () => void) =>
    $(id).addEventListener('click', () => {
      menu.classList.remove('open');
      action();
    });
  menuAction('mLibrary', () => void showLibrary());
  menuAction('mExport', () => void exportOpenScore());
  menuAction('mPdf', () => score && showPdfDialog(score));
  menuAction('mRename', () => showRenameDialog());

  // ---------------------------------------------------------------- dialogs

  const nameInput = $<HTMLInputElement>('fName');
  const barsInput = $<HTMLInputElement>('fBars');
  const barsValue = () => clamp(Math.round(Number(barsInput.value)) || DEFAULT_BARS, MIN_BARS, MAX_BARS);

  function showNewDialog(): void {
    nameInput.value = '';
    nameInput.classList.remove('invalid');
    barsInput.value = String(DEFAULT_BARS);
    document.querySelector<HTMLInputElement>('input[name=arr][value=single]')!.checked = true;
    openOverlay('newDlg');
    if (!('ontouchstart' in window)) nameInput.focus();   // on iPad, do not pop the keyboard up at once
  }

  $('barsMinus').addEventListener('click', () => (barsInput.value = String(clamp(barsValue() - 1, MIN_BARS, MAX_BARS))));
  $('barsPlus').addEventListener('click', () => (barsInput.value = String(clamp(barsValue() + 1, MIN_BARS, MAX_BARS))));
  barsInput.addEventListener('blur', () => (barsInput.value = String(barsValue())));
  nameInput.addEventListener('input', () => nameInput.classList.remove('invalid'));
  $('newForm').addEventListener('submit', e => {
    e.preventDefault();
    const name = nameInput.value.trim();
    if (!name) {
      nameInput.classList.add('invalid');
      nameInput.focus();
      return;
    }
    const arrangement = document.querySelector<HTMLInputElement>('input[name=arr]:checked')!.value as Arrangement;
    (document.activeElement as HTMLElement | null)?.blur();   // hide the iPad keyboard
    void addAndOpen(createScore(name, arrangement, barsValue()), false);
  });
  $('newCancel').addEventListener('click', () => closeOverlay('newDlg'));

  document.querySelectorAll<HTMLButtonElement>('[data-paper]').forEach(b =>
    b.addEventListener('click', () => void exportPdf(b.dataset.paper as Paper)),
  );
  $('pdfCancel').addEventListener('click', () => closeOverlay('pdfDlg'));
  $('pdfDlg').addEventListener('pointerdown', e => {
    if (e.target === $('pdfDlg')) closeOverlay('pdfDlg');
  });

  const renameInput = $<HTMLInputElement>('fRename');

  /** Renames a score on the list, or the open score when there is no entry. */
  function showRenameDialog(entry: Entry | null = null): void {
    if (!entry && !score) return;
    stage.finishInput();
    renameEntry = entry;
    renameInput.value = entry ? entry.name : score!.name;
    renameInput.classList.remove('invalid');
    openOverlay('renameDlg');
    renameInput.focus();
    renameInput.select();
  }

  renameInput.addEventListener('input', () => renameInput.classList.remove('invalid'));
  $('renameForm').addEventListener('submit', e => {
    e.preventDefault();
    const name = renameInput.value.trim();
    if (!name) {
      renameInput.classList.add('invalid');
      renameInput.focus();
      return;
    }
    renameInput.blur();   // hide the iPad keyboard
    closeOverlay('renameDlg');
    if (renameEntry) {
      const entry = renameEntry;
      if (name !== entry.name) void renameScore(entry.id, name).then(refreshLibrary);
      return;
    }
    if (!score || name === score.name) return;
    history.exec(score, { type: 'rename', before: score.name, after: name });
    changed();
    stage.redrawStaff();
  });
  $('renameCancel').addEventListener('click', () => closeOverlay('renameDlg'));
  $('renameDlg').addEventListener('pointerdown', e => {
    if (e.target === $('renameDlg')) closeOverlay('renameDlg');
  });

  initQrDialog();

  // ---------------------------------------------------------------- keyboard (desktop)

  const isField = (t: EventTarget | null) => t instanceof Element && t.closest('input, select, textarea, .selectable') !== null;

  document.addEventListener('keydown', e => {
    if (isField(e.target)) return;
    if (anyOverlayOpen()) {
      if (e.key === 'Escape') {
        closeOverlay('qrDlg');
        closeOverlay('pdfDlg');
        closeOverlay('renameDlg');
        closeOverlay('rowDlg');
        closeOverlay('newDlg');
      }
      return;
    }
    if (libraryOpen()) return;
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();
    if (mod && key === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    } else if (mod && key === 'y') {
      e.preventDefault();
      redo();
    } else if (mod && key === 's') {
      e.preventDefault();
      void exportOpenScore();
    } else if (!mod && (e.key === 'ArrowLeft' || e.key === 'PageUp')) {
      showPage(pageIndex - 1);
    } else if (!mod && (e.key === 'ArrowRight' || e.key === 'PageDown')) {
      showPage(pageIndex + 1);
    }
  });

  // ---------------------------------------------------------------- browser behaviour

  // Stop the iPad Safari side effects that ruin drawing: page scroll and bounce, the
  // long-press callout and magnifier, pinch zoom of the whole site, text selection.
  document.addEventListener(
    'touchmove',
    e => {
      if (!(e.target as Element).closest('#toolbar, .card, #library')) e.preventDefault();
    },
    { passive: false },
  );
  $('stage').addEventListener('touchstart', e => e.preventDefault(), { passive: false });
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(type, e => e.preventDefault());
  document.addEventListener('dblclick', e => {
    if (!isField(e.target)) e.preventDefault();
  });
  document.addEventListener('contextmenu', e => {
    if (!isField(e.target)) e.preventDefault();
  });
  document.addEventListener('selectstart', e => {
    if (!isField(e.target)) e.preventDefault();
  });
  document.addEventListener('dragstart', e => e.preventDefault());

  // iPad Safari does not reliably fire unload events, so the score is written when the page is hidden.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stage.finishInput();
      void saver.flush();
    } else {
      sync.request();
    }
  });
  window.addEventListener('pagehide', () => void saver.flush());

  // ---------------------------------------------------------------- start

  $('libVersion').textContent = `Version ${__VERSION__}`;
  refreshUI();
  // Ask the browser not to delete the scores when the device runs low on space.
  void navigator.storage?.persist?.().catch(() => {});
  void (async () => {
    let last: string | null = null;
    try {
      last = localStorage.getItem(OPEN_KEY);
    } catch {
      // Start on the list of scores.
    }
    const stored = last ? await loadScore(last) : null;
    if (last && stored) openScore(last, stored);
    else await showLibrary();
  })();
}
