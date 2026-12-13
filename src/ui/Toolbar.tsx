import { useApp } from './context';
import { Icons } from './icons';

const PEN_LABELS = ['Pen, thin', 'Pen, medium', 'Pen, thick'];

export function Toolbar() {
  const [view, app] = useApp();
  const has = view.scoreName !== null;

  return (
    <div id="toolbar">
      <button className="tb" id="backBtn" title="All scores" aria-label="All scores" onClick={() => void app.showLibrary()}>
        {Icons.prev}
      </button>
      <span id="scoreName">{view.scoreName ?? 'Enerscore'}</span>
      <span className="sep" />
      {PEN_LABELS.map((label, i) => (
        <button
          key={label}
          className={`tb${view.toolKind === 'pen' && view.penIndex === i ? ' active' : ''}`}
          title={label}
          aria-label={label}
          disabled={!has}
          onClick={() => app.setPen(i)}
        >
          {Icons.pens[i]}
        </button>
      ))}
      <button className={`tb${view.toolKind === 'eraser' ? ' active' : ''}`} title="Eraser" aria-label="Eraser" disabled={!has} onClick={() => app.setEraser()}>
        {Icons.eraser}
      </button>
      <span className="sep" />
      <button className="tb" title="Undo" aria-label="Undo" disabled={!view.canUndo} onClick={() => app.undo()}>
        {Icons.undo}
      </button>
      <button className="tb" title="Redo" aria-label="Redo" disabled={!view.canRedo} onClick={() => app.redo()}>
        {Icons.redo}
      </button>
      <span className="grow" />
      <button className="tb" id="zoomBtn" title="Zoom" aria-label="Zoom" disabled={!has} onClick={() => app.nextZoom()}>
        {view.zoomLabel}
      </button>
      <button className="tb" title="Add page" aria-label="Add page" disabled={!has} onClick={() => app.addPage()}>
        {Icons.addPage}
      </button>
      <button className="tb" title="Remove page" aria-label="Remove page" disabled={!has || view.pageCount < 2} onClick={() => app.askRemovePage()}>
        {Icons.removePage}
      </button>
      <span className="sep" />
      <button className="tb" title="Previous page" aria-label="Previous page" disabled={!has || view.pageIndex === 0} onClick={() => app.showPage(view.pageIndex - 1)}>
        {Icons.prev}
      </button>
      <span id="pageInfo">{has ? `${view.pageIndex + 1} / ${view.pageCount}` : ''}</span>
      <button className="tb" title="Next page" aria-label="Next page" disabled={!has || view.pageIndex >= view.pageCount - 1} onClick={() => app.showPage(view.pageIndex + 1)}>
        {Icons.next}
      </button>
    </div>
  );
}
