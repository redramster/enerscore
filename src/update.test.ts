import { describe, expect, it, vi } from 'vitest';
import { UpdateGate } from './update';

describe('UpdateGate', () => {
  it('does not reload when the app installs its first offline copy', () => {
    const reload = vi.fn();
    const gate = new UpdateGate(reload, () => true, false);
    gate.newVersionActive();
    gate.idleNow();
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads at once when a new version arrives on the list of scores', () => {
    const reload = vi.fn();
    new UpdateGate(reload, () => true, true).newVersionActive();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('waits while a score is open, and reloads when the user returns to the list', () => {
    const reload = vi.fn();
    let idle = false;
    const gate = new UpdateGate(reload, () => idle, true);
    gate.newVersionActive();
    expect(reload).not.toHaveBeenCalled();
    idle = true;
    gate.idleNow();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload on return to the list when there is no new version', () => {
    const reload = vi.fn();
    new UpdateGate(reload, () => true, true).idleNow();
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads one time only', () => {
    const reload = vi.fn();
    const gate = new UpdateGate(reload, () => true, true);
    gate.newVersionActive();
    gate.newVersionActive();
    gate.idleNow();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads for a later version after a first install in the same visit', () => {
    const reload = vi.fn();
    const gate = new UpdateGate(reload, () => true, false);
    gate.newVersionActive();
    gate.newVersionActive();
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
