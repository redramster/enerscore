// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChordVariationsDialog, LineOptionsDialog, NewScoreDialog, TransposeDialog, RemovePageDialog, RenameDialog, RowDialog, ScorePlaylistsDialog, AddScoresDialog } from './dialogs';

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
    expect(onCreate).toHaveBeenCalledWith('Waltz', 'piano', 16, 0);
  });

  it('sets a key signature, shown with its major key', () => {
    const onCreate = vi.fn();
    render(<NewScoreDialog onCreate={onCreate} onCancel={() => {}} />);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Waltz' } });
    expect(screen.getByText('None · C major')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'More flats' }));
    fireEvent.click(screen.getByRole('button', { name: 'More flats' }));
    expect(screen.getByText('2 ♭ · B♭ major')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    expect(onCreate).toHaveBeenCalledWith('Waltz', 'single', 4, -2);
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
    render(<ChordVariationsDialog root="C" accidental="" current="maj7" onRoot={() => {}} onAccidental={() => {}} onBass={() => {}} onPick={onPick} onOk={() => {}} onCancel={() => {}} />);
    expect(screen.getByRole('heading').textContent).toBe('Cmaj7');
    expect(screen.getByRole('button', { name: 'Cmaj7' }).className).toBe('on');
    fireEvent.click(screen.getByRole('button', { name: 'C9' }));
    expect(onPick).toHaveBeenCalledWith('9');
    fireEvent.click(screen.getByRole('button', { name: 'C' }));
    expect(onPick).toHaveBeenCalledWith('');
    expect(screen.getByRole('button', { name: 'Cm' })).toBeTruthy();
  });

  it('has OK beside Cancel', () => {
    const [onOk, onCancel] = [vi.fn(), vi.fn()];
    render(<ChordVariationsDialog root="C" accidental="" current="" onRoot={() => {}} onAccidental={() => {}} onBass={() => {}} onPick={() => {}} onOk={onOk} onCancel={onCancel} />);
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    expect(onOk).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe('ChordVariationsDialog chord letter', () => {
  it('shows the letter in a pulldown and changes it', () => {
    const onRoot = vi.fn();
    render(<ChordVariationsDialog root="D" accidental="" current="m" onRoot={onRoot} onAccidental={() => {}} onBass={() => {}} onPick={() => {}} onOk={() => {}} onCancel={() => {}} />);
    const select = screen.getByRole('combobox', { name: 'Chord letter' }) as HTMLSelectElement;
    expect(select.value).toBe('D');
    expect([...select.options].map(o => o.value)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
    fireEvent.change(select, { target: { value: 'G' } });
    expect(onRoot).toHaveBeenCalledWith('G');
  });
});

describe('ChordVariationsDialog flat and sharp', () => {
  it('shows none, flat and sharp, marks the current one, and names the chords with it', () => {
    const onAccidental = vi.fn();
    render(<ChordVariationsDialog root="B" accidental="♭" current="7" onRoot={() => {}} onAccidental={onAccidental} onBass={() => {}} onPick={() => {}} onOk={() => {}} onCancel={() => {}} />);
    const radios = screen.getAllByRole('radio').filter(r => r.closest('[aria-label="Flat or sharp"]'));
    expect(radios.map(r => r.textContent)).toEqual(['None', '♭ Flat', '♯ Sharp']);
    expect(radios.map(r => r.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false']);
    expect(screen.getByRole('heading').textContent).toBe('B♭7');
    expect(screen.getByRole('button', { name: 'B♭m7' })).toBeTruthy();
    fireEvent.click(radios[2]);
    expect(onAccidental).toHaveBeenCalledWith('♯');
  });
});

describe('LineOptionsDialog', () => {
  it('saves the bars, the time signature, and the repeats and endings of each bar', () => {
    const onSave = vi.fn();
    render(<LineOptionsDialog line={1} options={{}} defaultBars={4} onSave={onSave} onCancel={() => {}} />);
    expect(screen.getByRole('heading').textContent).toBe('Line 2');
    fireEvent.click(screen.getByRole('button', { name: 'Fewer bars' }));
    fireEvent.click(screen.getByRole('radio', { name: '3/4' }));
    // Two taps in one go: both must count.
    act(() => {
      screen.getByRole('button', { name: 'Bar 1 start repeat' }).click();
      screen.getByRole('button', { name: 'Bar 3 end repeat' }).click();
    });
    fireEvent.click(screen.getAllByRole('radio', { name: '1.' })[2]);
    expect(screen.queryByText('Bar 4')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith({ bars: 3, time: '3/4', key: undefined, bar: [{ repeatStart: true }, {}, { repeatEnd: true, volta: 1 }] });
  });

  it('starts from the line\'s options', () => {
    render(<LineOptionsDialog line={0} options={{ bars: 2, time: '6/8', bar: [{}, { volta: 2 }] }} defaultBars={4} onSave={() => {}} onCancel={() => {}} />);
    expect(screen.getByRole('radio', { name: '6/8' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getAllByText(/^Bar \d$/)).toHaveLength(2);
    expect(screen.getAllByRole('radio', { name: '2.' })[1].getAttribute('aria-checked')).toBe('true');
  });
});

describe('LineOptionsDialog key signature', () => {
  it('keeps the key of the line, and steps through flats and sharps', () => {
    const onSave = vi.fn();
    render(<LineOptionsDialog line={0} options={{ key: -1 }} defaultBars={4} onSave={onSave} onCancel={() => {}} />);
    expect(screen.getByText('1 ♭ · F major')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'More sharps' }));
    fireEvent.click(screen.getByRole('button', { name: 'More sharps' }));
    expect(screen.getByText('1 ♯ · G major')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave.mock.calls[0][0]).toMatchObject({ key: 1 });
  });
});

describe('ChordVariationsDialog bass note', () => {
  it('shows the slash chord, sets a bass note and its flat, and removes it', () => {
    const onBass = vi.fn();
    render(<ChordVariationsDialog root="C" accidental="" current="m7" bass={{ root: 'B', accidental: '♭' }} onRoot={() => {}} onAccidental={() => {}} onBass={onBass} onPick={() => {}} onOk={() => {}} onCancel={() => {}} />);
    expect(screen.getByRole('heading').textContent).toBe('Cm7/B♭');
    fireEvent.click(screen.getByRole('radio', { name: '/G' }));
    expect(onBass).toHaveBeenLastCalledWith({ root: 'G', accidental: '♭' });
    fireEvent.click(screen.getByRole('radio', { name: '/B♯' }));
    expect(onBass).toHaveBeenLastCalledWith({ root: 'B', accidental: '♯' });
    fireEvent.click(screen.getByRole('radio', { name: 'No bass' }));
    expect(onBass).toHaveBeenLastCalledWith(null);
  });
});

describe('TransposeDialog', () => {
  it('says how many hand-drawn strokes stay, and nothing when there are none', () => {
    render(<TransposeDialog currentKey={0} handDrawn={12} onTranspose={() => {}} onCancel={() => {}} />);
    expect(screen.getByText(/12 hand-drawn strokes will not move/)).toBeTruthy();
    cleanup();
    render(<TransposeDialog currentKey={0} handDrawn={0} onTranspose={() => {}} onCancel={() => {}} />);
    expect(screen.queryByText(/hand-drawn/)).toBeNull();
  });

  it('transposes up or down by an interval, and shows the key it leads to', () => {
    const onTranspose = vi.fn();
    render(<TransposeDialog handDrawn={0} currentKey={-1} onTranspose={onTranspose} onCancel={() => {}} />);
    expect(screen.getByText(/Up 2 semitones: F major → G major/)).toBeTruthy();   // up 2 semitones by default
    expect(screen.getAllByRole('radio').filter(r => r.closest('[aria-label="Semitones"]')).map(r => r.textContent)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12']);
    fireEvent.click(screen.getByRole('radio', { name: 'Down' }));
    fireEvent.click(screen.getByRole('radio', { name: '3' }));
    expect(screen.getByText(/Down 3 semitones: F major → D major/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Transpose' }));
    expect(onTranspose).toHaveBeenCalledWith({ steps: -2, semitones: -3 });
  });

  it('sets the interval for a transposing instrument', () => {
    const onTranspose = vi.fn();
    render(<TransposeDialog handDrawn={0} currentKey={0} onTranspose={onTranspose} onCancel={() => {}} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Down' }));
    fireEvent.click(screen.getByRole('button', { name: 'For E♭ instrument' }));
    expect(screen.getByText(/Up 9 semitones: C major → A major/)).toBeTruthy();
    expect(screen.getByRole('radio', { name: '9' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Transpose' }));
    expect(onTranspose).toHaveBeenCalledWith({ steps: 5, semitones: 9 });
  });

  it('goes to a chosen key, the shorter way or the way chosen', () => {
    const onTranspose = vi.fn();
    render(<TransposeDialog handDrawn={0} currentKey={0} onTranspose={onTranspose} onCancel={() => {}} />);
    fireEvent.click(screen.getByRole('radio', { name: 'To key' }));
    expect(screen.getByRole('button', { name: 'Transpose' }).hasAttribute('disabled')).toBe(true);   // C to C
    fireEvent.click(screen.getByRole('radio', { name: 'G' }));
    fireEvent.click(screen.getByRole('button', { name: 'Transpose' }));
    expect(onTranspose).toHaveBeenLastCalledWith({ steps: -3, semitones: -5 });   // down a 4th is shorter
    fireEvent.click(screen.getByRole('radio', { name: 'Up' }));
    fireEvent.click(screen.getByRole('button', { name: 'Transpose' }));
    expect(onTranspose).toHaveBeenLastCalledWith({ steps: 4, semitones: 7 });
  });
});

describe('playlist dialogs', () => {
  const entry = { id: 's1', name: 'Blue Bossa', arrangement: 'single' as const, pages: 1, updatedAt: 1, exportedAt: null, sync: null, versionedAt: null, file: null };

  it('ticks the playlists a score is in, and changes one at a tap', () => {
    const onToggle = vi.fn();
    const playlists = [
      { id: 'a', name: 'Ballads', scoreIds: ['s2'], updatedAt: 1 },
      { id: 'b', name: 'Gig', scoreIds: ['s1', 's2'], updatedAt: 1 },
    ];
    render(<ScorePlaylistsDialog name="Blue Bossa" playlists={playlists} scoreId="s1" onToggle={onToggle} onNew={() => {}} onClose={() => {}} />);
    const boxes = screen.getAllByRole('checkbox') as HTMLInputElement[];
    expect(boxes.map(b => b.checked)).toEqual([false, true]);
    fireEvent.click(boxes[0]);
    expect(onToggle).toHaveBeenCalledWith('a', true);
    fireEvent.click(boxes[1]);
    expect(onToggle).toHaveBeenCalledWith('b', false);
  });

  it('offers to take a score out of the playlist it is shown in', () => {
    const onAction = vi.fn();
    render(<RowDialog entry={entry} playlist="Gig" drive={false} onAction={onAction} onCancel={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove from “Gig”' }));
    expect(onAction).toHaveBeenCalledWith('removeFromPlaylist');
    cleanup();
    render(<RowDialog entry={entry} drive={false} onAction={onAction} onCancel={() => {}} />);
    expect(screen.queryByText(/Remove from/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Playlists…' }));
    expect(onAction).toHaveBeenCalledWith('playlists');
  });

  it('offers to save a version in Drive only while signed in to Google', () => {
    const onAction = vi.fn();
    render(<RowDialog entry={entry} drive={false} onAction={onAction} onCancel={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Save version in Drive' })).toBeNull();
    cleanup();
    render(<RowDialog entry={entry} drive onAction={onAction} onCancel={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Save version in Drive' }));
    expect(onAction).toHaveBeenCalledWith('saveVersion');
  });

  it('adds the ticked scores, found by a search, in the order they were ticked', () => {
    const onAdd = vi.fn();
    const mk = (id: string, name: string) => ({ ...entry, id, name });
    const entries = [mk('s1', 'Blue Bossa'), mk('s2', 'Autumn Leaves'), mk('s3', 'Blue Monk'), mk('s4', 'Solar')];
    const playlist = { id: 'p', name: 'Gig', scoreIds: ['s4'], updatedAt: 1 };
    render(<AddScoresDialog playlist={playlist} entries={entries} onAdd={onAdd} onCancel={() => {}} />);
    expect(screen.queryByText('Solar')).toBeNull();   // already in the playlist
    expect((screen.getByRole('button', { name: 'Add' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search scores' }), { target: { value: 'blue' } });
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Blue Monk' }));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search scores' }), { target: { value: '' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Autumn Leaves' }));
    expect((screen.getByRole('checkbox', { name: 'Blue Monk' }) as HTMLInputElement).checked).toBe(true);   // a tick stays when the search changes
    fireEvent.click(screen.getByRole('button', { name: 'Add 2 scores' }));
    expect(onAdd).toHaveBeenCalledWith(['s3', 's2']);
  });
});
