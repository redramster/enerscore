import { useApp } from './context';
import { Icons } from './icons';

/**
 * The bar at the top of the score screen: back, the name, Save version, zoom and the pages.
 * Versions live in Google Drive, so the * and Save show only for a user of Google sign-in.
 */
export function Toolbar() {
  const [view, app] = useApp();
  const has = view.scoreName !== null;
  const versions = has && view.auth.state !== 'signedOut';
  const unsaved = versions && view.unversioned;

  return (
    <div id="toolbar">
      <button className="tb" id="backBtn" title="All scores" aria-label="All scores" onClick={() => void app.showLibrary()}>
        {Icons.prev}
      </button>
      <span id="scoreName">
        <span className="name">{view.scoreName ?? 'Enerscore'}</span>
        {unsaved && <span className="unversioned" title="Changed since the last version saved in Google Drive">*</span>}
      </span>
      {versions && (
        <button
          className="tb"
          title={unsaved ? 'Save version in Google Drive' : 'This version is saved in Google Drive'}
          aria-label="Save version"
          disabled={!unsaved || view.savingVersion}
          onClick={() => void app.saveOpenVersion()}
        >
          {Icons.save}
        </button>
      )}
      <span className="grow" />
      {!view.pdf && (
        <button className="tb" title="Transpose" aria-label="Transpose" disabled={!has} onClick={() => app.openTranspose()}>
          {Icons.transpose}
        </button>
      )}
      {view.pdf && (
        <button
          className={`tb${view.musicTools ? ' active' : ''}`}
          title={view.musicTools ? 'Music tools on: notes and signs snap to the staffs found on this PDF' : 'Music tools off: the pen draws plain ink'}
          aria-label="Music tools"
          aria-pressed={view.musicTools}
          disabled={!has}
          onClick={() => app.setMusicTools(!view.musicTools)}
        >
          {Icons.staff}
        </button>
      )}
      <button className="tb" title="Full screen" aria-label="Full screen" disabled={!has} onClick={() => app.enterFullScreen()}>
        {Icons.expand}
      </button>
      <button className="tb" id="zoomBtn" title="Zoom" aria-label="Zoom" disabled={!has} onClick={() => app.nextZoom()}>
        {view.zoomLabel}
      </button>
      {!view.pdf && (
        <>
          <button className="tb" title="Add page" aria-label="Add page" disabled={!has} onClick={() => app.addPage()}>
            {Icons.addPage}
          </button>
          <button className="tb" title="Remove page" aria-label="Remove page" disabled={!has || view.pageCount < 2} onClick={() => app.askRemovePage()}>
            {Icons.removePage}
          </button>
        </>
      )}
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
