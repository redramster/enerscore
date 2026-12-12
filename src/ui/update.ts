import { UpdateGate } from '../update';

/**
 * Keeps the installed app current. iPadOS resumes a Home Screen app from memory and
 * does not load the page again, so the app checks for a new version each time the
 * user returns to it. Returns the function to call when the list of scores shows.
 */
export function watchForUpdates(idle: () => boolean): () => void {
  // The dev server has no offline copy to update.
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return () => {};

  const sw = navigator.serviceWorker;
  const gate = new UpdateGate(() => window.location.reload(), idle, sw.controller !== null);
  sw.addEventListener('controllerchange', () => gate.newVersionActive());

  void sw
    .register(`${import.meta.env.BASE_URL}sw.js`)
    .then(registration => {
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) void registration.update().catch(() => {});
      });
    })
    .catch(() => {});

  return () => gate.idleNow();
}
