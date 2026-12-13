// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChordVariationsDialog, NewScoreDialog, RemovePageDialog, RenameDialog } from './dialogs';

afterEach(cleanup);

describe('NewScoreDialog', () => {
  it('needs a name', () => {
    const onCreate = vi.fn();
    render(<NewScoreDialog onCreate={onCreate} onCancel={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    expect(onCreate).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Name').classList.contains('invalid')).toBe(true);
  });

  it('creates with the name, the arrangement and the bars, within the limits', () => {
    const onCreate = vi.fn();
    render(<NewScoreDialog onCreate={onCreate} onCancel={() => {}} />);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '  Waltz  ' } });
    fireEvent.click(screen.getByText('2 staves (piano)'));
    fireEvent.change(screen.getByLabelText('Bars per line'), { target: { value: '40' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    expect(onCreate).toHaveBeenCalledWith('Waltz', 'piano', 16);
  });
});

describe('RenameDialog', () => {
  it('starts with the current name and renames', () => {
    const onRename = vi.fn();
    render(<RenameDialog initial="Prelude" onRename={onRename} onCancel={() => {}} />);
    const input = screen.getByLabelText('Name') as HTMLInputElement;
    expect(input.value).toBe('Prelude');
    fireEvent.change(input, { target: { value: 'Etude' } });
    fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
    expect(onRename).toHaveBeenCalledWith('Etude');
  });
});

describe('RemovePageDialog', () => {
  it('asks about the page by its number, and removes it only on Remove', () => {
    const onRemove = vi.fn();
    const onCancel = vi.fn();
    render(<RemovePageDialog page={2} onRemove={onRemove} onCancel={onCancel} />);
    expect(screen.getByRole('heading').textContent).toBe('Remove page 2?');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onRemove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Remove page' }));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });
});

describe('ChordVariationsDialog', () => {
  it('lists the variations with the root, marks the current one, and picks one', () => {
    const onPick = vi.fn();
    render(<ChordVariationsDialog root="C" current="maj7" onPick={onPick} onCancel={() => {}} />);
    expect(screen.getByRole('heading').textContent).toBe('Cmaj7');
    expect(screen.getByRole('button', { name: 'Cmaj7' }).className).toBe('on');
    fireEvent.click(screen.getByRole('button', { name: 'C9' }));
    expect(onPick).toHaveBeenCalledWith('9');
    fireEvent.click(screen.getByRole('button', { name: 'C' }));
    expect(onPick).toHaveBeenCalledWith('');
    expect(screen.getByRole('button', { name: 'Cm' })).toBeTruthy();
  });
});
