// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppView } from '../app/controller';
import type { SyncView } from '../app/syncRunner';
import { AccountButton } from './Account';

afterEach(cleanup);

const account = { name: 'Dana', email: 'dana@example.com' };
const idle: SyncView = { connected: true, busy: false, failure: null, last: null, lastAt: null };

function show(auth: AppView['auth'], sync: SyncView = idle) {
  const props = { onConnect: vi.fn(), onSync: vi.fn(), onQr: vi.fn(), onSignOut: vi.fn() };
  render(<AccountButton auth={auth} sync={sync} {...props} />);
  return props;
}

describe('AccountButton', () => {
  it('signs in with Google on a tap when signed out', () => {
    const props = show({ state: 'signedOut', account: null, problem: null });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }));
    expect(props.onConnect).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('reconnects on a tap when the access ended, and shows a warning mark', () => {
    const props = show({ state: 'expired', account, problem: null });
    const button = screen.getByRole('button', { name: 'Reconnect to Google' });
    expect(button.querySelector('.badge.warn')).not.toBeNull();
    fireEvent.click(button);
    expect(props.onConnect).toHaveBeenCalledTimes(1);
  });

  it('cannot be tapped while the Google window is open', () => {
    show({ state: 'connecting', account: null, problem: null });
    expect((screen.getByRole('button', { name: 'Signing in with Google' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('opens the menu when signed in, with the account and the sync state', () => {
    show({ state: 'connected', account, problem: null });
    fireEvent.click(screen.getByRole('button', { name: 'Google account dana@example.com' }));
    expect(screen.getByRole('menu').textContent).toContain('dana@example.com');
    expect(screen.getByRole('status').textContent).toBe('Not synced yet.');
  });

  it('runs the menu items, and the QR code and sign-out close the menu', () => {
    const props = show({ state: 'connected', account, problem: null });
    const open = () => fireEvent.click(screen.getByRole('button', { name: /Google account/ }));
    open();
    fireEvent.click(screen.getByRole('menuitem', { name: /Sync now/ }));
    expect(props.onSync).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('menuitem', { name: /Open on iPad/ }));
    expect(props.onQr).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
    open();
    fireEvent.click(screen.getByRole('menuitem', { name: /Sign out/ }));
    expect(props.onSignOut).toHaveBeenCalledTimes(1);
  });

  it('closes the menu on a tap outside it', () => {
    show({ state: 'connected', account, problem: null });
    fireEvent.click(screen.getByRole('button', { name: /Google account/ }));
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('marks a sync problem on the button and in the menu', () => {
    show({ state: 'connected', account, problem: null }, { ...idle, failure: 'Google Drive error 500' });
    const button = screen.getByRole('button', { name: /Google account/ });
    expect(button.querySelector('.badge.problem')).not.toBeNull();
    fireEvent.click(button);
    expect(screen.getByRole('status').textContent).toContain('Google Drive error 500');
  });

  it('turns while a sync runs, and the sync item waits', () => {
    show({ state: 'connected', account, problem: null }, { ...idle, busy: true });
    const button = screen.getByRole('button', { name: /Google account/ });
    expect(button.classList.contains('busy')).toBe(true);
    fireEvent.click(button);
    expect((screen.getByRole('menuitem', { name: /Sync now/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('shows the account photo, and the first letter when there is no photo', () => {
    show({ state: 'connected', account: { ...account, picture: 'https://example.com/p.jpg' }, problem: null });
    expect(document.querySelector('.avatarBtn img')!.getAttribute('src')).toBe('https://example.com/p.jpg');
    cleanup();
    show({ state: 'connected', account, problem: null });
    expect(document.querySelector('.avatarBtn .avatar')!.textContent).toBe('D');
  });
});
