import { createContext, useContext, useSyncExternalStore } from 'react';
import type { AppController, AppView } from '../app/controller';

export const AppContext = createContext<AppController | null>(null);

/** The current view of the app, and the controller to change it. */
export function useApp(): [AppView, AppController] {
  const app = useContext(AppContext);
  if (!app) throw new Error('useApp needs an AppContext provider');
  return [useSyncExternalStore(app.subscribe, app.getSnapshot), app];
}
