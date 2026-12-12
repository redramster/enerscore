import './styles.css';
import { startApp } from './ui/app';

startApp();

// The service worker keeps a copy of the app, so the installed app opens without a network.
// The dev server has no copy to keep.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
}
