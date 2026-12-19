// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppController, AppView } from '../app/controller';
import { AppContext } from './context';
import { Toolbar } from './Toolbar';

afterEach(cleanup);

function show(over: Partial<AppView>) {
  const view = {
    scoreName: 'Blue Bossa', unversioned: false, savingVersion: false, pdf: false, musicTools: false,
    pageIndex: 0, pageCount: 1, zoomLabel: '100%',
    auth: { state: 'connected', account: { name: 'Dana', email: 'dana@example.com' }, problem: null },
    ...over,
  } as AppView;
  const app = { subscribe: () => () => {}, getSnapshot: () => view, saveOpenVersion: vi.fn() } as unknown as AppController;
  render(
    <AppContext.Provider value={app}>
      <Toolbar />
    </AppContext.Provider>,
  );
  return { app, save: () => screen.queryByRole('button', { name: 'Save version' }) as HTMLButtonElement | null };
}

describe('Toolbar Save version', () => {
  it('marks a changed score with * and saves it on a tap', () => {
    const { app, save } = show({ unversioned: true });
    expect(screen.getByText('*')).toBeTruthy();
    fireEvent.click(save()!);
    expect(app.saveOpenVersion).toHaveBeenCalledTimes(1);
  });

  it('turns Save off and hides * when Drive keeps this version', () => {
    const { save } = show({ unversioned: false });
    expect(screen.queryByText('*')).toBeNull();
    expect(save()!.disabled).toBe(true);
  });

  it('turns Save off while a save is under way', () => {
    expect(show({ unversioned: true, savingVersion: true }).save()!.disabled).toBe(true);
  });

  it('shows Save and * also on a PDF, and also when the Google access ended', () => {
    const { save } = show({ unversioned: true, pdf: true, auth: { state: 'expired', account: null, problem: null } });
    expect(save()!.disabled).toBe(false);
    expect(screen.getByText('*')).toBeTruthy();
  });

  it('shows neither without Google sign-in', () => {
    const { save } = show({ unversioned: true, auth: { state: 'signedOut', account: null, problem: null } });
    expect(save()).toBeNull();
    expect(screen.queryByText('*')).toBeNull();
  });
});
