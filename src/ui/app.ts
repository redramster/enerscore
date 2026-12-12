import { DraftSaver, readDraft } from '../draft';
import { History, pageToShow } from '../history';
import { createScore, DEFAULT_BARS, fileName, MAX_BARS, MIN_BARS, PEN_WIDTHS, type Arrangement, type Score } from '../model';
import type { Paper } from '../pdf';
import { pickScoreFile, saveScoreFile } from '../storage/web';
import { clamp } from '../util';
import { $, anyOverlayOpen, closeOverlay, openOverlay } from './dom';
import { initQrDialog } from './qr';
import { Stage, type Tool } from './stage';

/** The app shell: the open score, the toolbar, the menu and the dialogs. */
export function startApp(): void {
  let score: Score | null = null;
  let pageIndex = 0;
  let toolKind: Tool['kind'] = 'pen';
  let penIndex = 1;
  /** The score has changes that are not in a saved file. */
  let dirty = false;
  const history = new History();
  const draft = new DraftSaver(() => (score ? { score, dirty } : null));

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
        draft.schedule();
        refreshUI();
      }
      showRenameDialog();
    },
  });

  // ---------------------------------------------------------------- state changes

  function changed(): void {
    dirty = true;
    draft.schedule();
    refreshUI();
  }

  function setScore(next: Score, isDirty: boolean): void {
    stage.finishInput();
    score = next;
    pageIndex = 0;
    dirty = isDirty;
    history.clear();
    closeOverlay('newDlg');
    stage.scrollToTop();
    stage.refit();
    refreshUI();
    void draft.flush();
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
    $('dirtyDot').classList.toggle('on', has && dirty);
    $('pageInfo').textContent = score ? `${pageIndex + 1} / ${score.pages.length}` : '';
    $<HTMLButtonElement>('prevBtn').disabled = !has || pageIndex === 0;
    $<HTMLButtonElement>('nextBtn').disabled = !score || pageIndex >= score.pages.length - 1;
    $<HTMLButtonElement>('addPageBtn').disabled = !has;
    $<HTMLButtonElement>('undoBtn').disabled = !history.canUndo;
    $<HTMLButtonElement>('redoBtn').disabled = !history.canRedo;
    $<HTMLButtonElement>('mSave').disabled = !has;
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

  function confirmDiscard(): boolean {
    return !score || !dirty || window.confirm('The current score has unsaved changes. Continue without saving?');
  }

  function save(): void {
    if (!score) return;
    stage.finishInput();
    saveScoreFile(score);
    // The browser does not report whether the user finished the download.
    dirty = false;
    refreshUI();
    void draft.flush();
  }

  async function open(): Promise<void> {
    if (!confirmDiscard()) return;
    try {
      const opened = await pickScoreFile();
      if (opened) setScore(opened, false);
    } catch (err) {
      window.alert(`Could not open this file. ${err instanceof Error ? err.message : ''}`);
    }
  }

  async function exportPdf(paper: Paper): Promise<void> {
    if (!score) return;
    stage.finishInput();
    closeOverlay('pdfDlg');
    try {
      // The PDF library is large and loads on first use.
      const { buildPdf } = await import('../pdf');
      buildPdf(score, paper).save(fileName(score, 'pdf'));
    } catch (err) {
      window.alert(`Could not make the PDF. ${err instanceof Error ? err.message : ''}`);
    }
  }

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
  menuAction('mNew', () => {
    if (confirmDiscard()) showNewDialog();
  });
  menuAction('mOpen', () => void open());
  menuAction('mSave', save);
  menuAction('mPdf', () => openOverlay('pdfDlg'));
  menuAction('mRename', showRenameDialog);

  // ---------------------------------------------------------------- dialogs

  const nameInput = $<HTMLInputElement>('fName');
  const barsInput = $<HTMLInputElement>('fBars');
  const barsValue = () => clamp(Math.round(Number(barsInput.value)) || DEFAULT_BARS, MIN_BARS, MAX_BARS);

  /** The new-score dialog. It is the start screen when there is no score yet. */
  function showNewDialog(): void {
    const start = score === null;
    $('newDlg').classList.toggle('start', start);
    $('newCancel').style.display = start ? 'none' : '';
    $('startExtra').style.display = start ? '' : 'none';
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
    setScore(createScore(name, arrangement, barsValue()), true);
  });
  $('newCancel').addEventListener('click', () => closeOverlay('newDlg'));
  $('startOpen').addEventListener('click', () => void open());

  document.querySelectorAll<HTMLButtonElement>('[data-paper]').forEach(b =>
    b.addEventListener('click', () => void exportPdf(b.dataset.paper as Paper)),
  );
  $('pdfCancel').addEventListener('click', () => closeOverlay('pdfDlg'));
  $('pdfDlg').addEventListener('pointerdown', e => {
    if (e.target === $('pdfDlg')) closeOverlay('pdfDlg');
  });

  const renameInput = $<HTMLInputElement>('fRename');

  function showRenameDialog(): void {
    if (!score) return;
    stage.finishInput();
    renameInput.value = score.name;
    renameInput.classList.remove('invalid');
    openOverlay('renameDlg');
    renameInput.focus();
    renameInput.select();
  }

  renameInput.addEventListener('input', () => renameInput.classList.remove('invalid'));
  $('renameForm').addEventListener('submit', e => {
    e.preventDefault();
    if (!score) return;
    const name = renameInput.value.trim();
    if (!name) {
      renameInput.classList.add('invalid');
      renameInput.focus();
      return;
    }
    renameInput.blur();   // hide the iPad keyboard
    closeOverlay('renameDlg');
    if (name === score.name) return;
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
        if (score) closeOverlay('newDlg');
      }
      return;
    }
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
      save();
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
      if (!(e.target as Element).closest('#toolbar, .card')) e.preventDefault();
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

  window.addEventListener('beforeunload', e => {
    if (score && dirty) {
      e.preventDefault();
      e.returnValue = '';   // older Safari shows the warning only when this is set
    }
  });
  // iPad Safari does not reliably fire unload events, so the draft is written when the page is hidden.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stage.finishInput();
      void draft.flush();
    }
  });
  window.addEventListener('pagehide', () => void draft.flush());

  // ---------------------------------------------------------------- start

  refreshUI();
  void readDraft().then(saved => {
    if (score) return;   // the user was faster than the browser storage
    if (saved) setScore(saved.score, saved.dirty);
    else showNewDialog();
  });
}
