import type { AppController } from './controller';

const isField = (t: EventTarget | null) => t instanceof Element && t.closest('input, select, textarea, .selectable') !== null;

/**
 * Stops the iPad Safari side effects that ruin drawing (page scroll and bounce, the
 * long-press callout and magnifier, pinch zoom of the whole site, text selection),
 * and passes page-level events to the app.
 */
export function installBrowserHandlers(app: AppController): void {
  document.addEventListener(
    'touchmove',
    e => {
      if (!(e.target as Element).closest('#toolbar, #bottombar, .card, #library, .popover')) e.preventDefault();
    },
    { passive: false },
  );
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(type, e => e.preventDefault());
  for (const type of ['dblclick', 'contextmenu', 'selectstart'] as const) {
    document.addEventListener(type, e => {
      if (!isField(e.target)) e.preventDefault();
    });
  }
  document.addEventListener('dragstart', e => e.preventDefault());
  document.addEventListener('keydown', e => app.key(e));
  // iPad Safari does not reliably fire unload events, so the score is written when the page is hidden.
  document.addEventListener('visibilitychange', () => (document.hidden ? app.hidden() : app.visible()));
  window.addEventListener('pagehide', () => app.hidden());
}
