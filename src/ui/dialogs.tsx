import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { RowAction } from '../app/controller';
import { ACCIDENTALS, MENU_SUFFIXES, ROOTS, type Accidental, type Bass, type Root } from '../chords';
import { INTERVALS, intervalBetweenKeys, keyName, transposeKey, type Interval } from '../pitch';
import type { Entry } from '../library';
import { DEFAULT_BARS, MAX_BARS, MAX_VOLTA, MIN_BARS, TIME_SIGNATURES, type Arrangement, type BarOptions, type LineOptions } from '../model';
import type { Paper } from '../pdf';
import { matchesSearch, type Playlist } from '../playlists';
import { handDrawnText } from '../transpose';
import { clamp } from '../util';

/** A dialog over the page. onClose: a tap on the dimmed background closes the dialog. */
function Overlay({ onClose, children }: { onClose?: () => void; children: ReactNode }) {
  return (
    <div className="overlay open" onPointerDown={e => e.target === e.currentTarget && onClose?.()}>
      {children}
    </div>
  );
}

const hideKeyboard = () => (document.activeElement as HTMLElement | null)?.blur();

/** A key signature as a count of sharps or flats, with the major key it means. */
function KeyField({ value, onChange }: { value: number; onChange(key: number): void }) {
  const label = value === 0 ? 'None · C major' : `${Math.abs(value)} ${value > 0 ? '♯' : '♭'} · ${keyName(value)}`;
  return (
    <div className="field">
      <span className="label">Key signature</span>
      <div className="stepper">
        <button type="button" aria-label="More flats" disabled={value <= -7} onClick={() => onChange(value - 1)}>♭</button>
        <span aria-live="polite" className="keyName">{label}</span>
        <button type="button" aria-label="More sharps" disabled={value >= 7} onClick={() => onChange(value + 1)}>♯</button>
      </div>
    </div>
  );
}

export function NewScoreDialog({ onCreate, onCancel }: { onCreate(name: string, arrangement: Arrangement, bars: number, key: number): void; onCancel(): void }) {
  const [name, setName] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [arrangement, setArrangement] = useState<Arrangement>('single');
  const [bars, setBars] = useState(String(DEFAULT_BARS));
  const [key, setKey] = useState(0);
  const nameRef = useRef<HTMLInputElement>(null);
  const barsValue = () => clamp(Math.round(Number(bars)) || DEFAULT_BARS, MIN_BARS, MAX_BARS);

  // On iPad, do not pop the keyboard up at once.
  useEffect(() => {
    if (!('ontouchstart' in window)) nameRef.current?.focus();
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setInvalid(true);
      nameRef.current?.focus();
      return;
    }
    hideKeyboard();
    onCreate(trimmed, arrangement, barsValue(), key);
  };

  const choice = (value: Arrangement, label: string) => (
    <label>
      <input type="radio" name="arr" value={value} checked={arrangement === value} onChange={() => setArrangement(value)} />
      <span>{label}</span>
    </label>
  );

  return (
    <Overlay>
      <form className="card" autoComplete="off" noValidate onSubmit={submit}>
        <h2>New score</h2>
        <div className="field">
          <label htmlFor="fName">Name</label>
          <input
            ref={nameRef}
            type="text"
            id="fName"
            maxLength={120}
            placeholder="Title of the score"
            enterKeyHint="done"
            className={invalid ? 'invalid' : undefined}
            value={name}
            onChange={e => {
              setName(e.target.value);
              setInvalid(false);
            }}
          />
        </div>
        <div className="field">
          <span className="label">Arrangement</span>
          <div className="seg">
            {choice('single', '1 stave')}
            {choice('piano', '2 staves (piano)')}
          </div>
        </div>
        <div className="field">
          <label htmlFor="fBars">Bars per line</label>
          <div className="stepper">
            <button type="button" aria-label="Fewer bars" onClick={() => setBars(String(clamp(barsValue() - 1, MIN_BARS, MAX_BARS)))}>−</button>
            <input type="number" id="fBars" inputMode="numeric" min={MIN_BARS} max={MAX_BARS} value={bars} onChange={e => setBars(e.target.value)} onBlur={() => setBars(String(barsValue()))} />
            <button type="button" aria-label="More bars" onClick={() => setBars(String(clamp(barsValue() + 1, MIN_BARS, MAX_BARS)))}>+</button>
          </div>
        </div>
        <KeyField value={key} onChange={setKey} />
        <div className="actions">
          <button type="button" className="btn" onClick={onCancel}>Cancel</button>
          <button type="submit" className="btn primary">Create</button>
        </div>
      </form>
    </Overlay>
  );
}

/** Asks for a name: a score's new name by default, or a playlist's with another title and button. */
export function RenameDialog({
  initial,
  title = 'Rename score',
  action = 'Rename',
  onRename,
  onCancel,
}: {
  initial: string;
  title?: string;
  action?: string;
  onRename(name: string): void;
  onCancel(): void;
}) {
  const [name, setName] = useState(initial);
  const [invalid, setInvalid] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setInvalid(true);
      ref.current?.focus();
      return;
    }
    hideKeyboard();
    onRename(trimmed);
  };

  return (
    <Overlay onClose={onCancel}>
      <form className="card" autoComplete="off" noValidate onSubmit={submit}>
        <h2>{title}</h2>
        <div className="field">
          <label htmlFor="fRename">Name</label>
          <input
            ref={ref}
            type="text"
            id="fRename"
            maxLength={120}
            enterKeyHint="done"
            className={invalid ? 'invalid' : undefined}
            value={name}
            onChange={e => {
              setName(e.target.value);
              setInvalid(false);
            }}
          />
        </div>
        <div className="actions">
          <button type="button" className="btn" onClick={onCancel}>Cancel</button>
          <button type="submit" className="btn primary">{action}</button>
        </div>
      </form>
    </Overlay>
  );
}

const ROW_ACTIONS: { action: RowAction; label: string; className?: string }[] = [
  { action: 'open', label: 'Open', className: 'primary' },
  { action: 'rename', label: 'Rename…' },
  { action: 'duplicate', label: 'Duplicate' },
  { action: 'playlists', label: 'Playlists…' },
  { action: 'export', label: 'Export score file' },
  { action: 'pdf', label: 'PDF…' },
  { action: 'saveVersion', label: 'Save version in Drive' },
  { action: 'delete', label: 'Delete', className: 'danger' },
];

/**
 * The actions of a score on the list. In a playlist's view it can also leave that playlist.
 * Save version needs Google Drive, so it shows only while the user is signed in.
 */
export function RowDialog({ entry, playlist, drive, onAction, onCancel }: { entry: Entry; playlist?: string; drive: boolean; onAction(action: RowAction): void; onCancel(): void }) {
  return (
    <Overlay onClose={onCancel}>
      <div className="card">
        <h2>{entry.name}</h2>
        <div className="choices">
          {/* A PDF cannot be exported yet. */}
          {ROW_ACTIONS.filter(({ action }) => drive || action !== 'saveVersion').map(({ action, label, className }) => (
            <button key={action} type="button" className={`btn${className ? ` ${className}` : ''}`} onClick={() => onAction(action)}>
              {label}
            </button>
          ))}
          {playlist !== undefined && (
            <button type="button" className="btn" onClick={() => onAction('removeFromPlaylist')}>
              Remove from “{playlist}”
            </button>
          )}
        </div>
        <div className="actions">
          <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </Overlay>
  );
}

export function PdfDialog({ onPaper, onCancel }: { onPaper(paper: Paper): void; onCancel(): void }) {
  return (
    <Overlay onClose={onCancel}>
      <div className="card">
        <h2>PDF</h2>
        <div className="actions">
          <button type="button" className="btn" onClick={onCancel}>Cancel</button>
          <button type="button" className="btn" onClick={() => onPaper('letter')}>Letter</button>
          <button type="button" className="btn primary" onClick={() => onPaper('a4')}>A4</button>
        </div>
      </div>
    </Overlay>
  );
}

export function RemovePageDialog({ page, onRemove, onCancel }: { page: number; onRemove(): void; onCancel(): void }) {
  return (
    <Overlay onClose={onCancel}>
      <div className="card">
        <h2>Remove page {page}?</h2>
        <p className="note">The page and everything drawn on it are removed. Undo puts it back.</p>
        <div className="actions">
          <button type="button" className="btn" onClick={onCancel}>Cancel</button>
          <button type="button" className="btn danger" onClick={onRemove}>Remove page</button>
        </div>
      </div>
    </Overlay>
  );
}

const ACCIDENTAL_LABELS: Record<Accidental, string> = { '': 'None', '♭': '♭ Flat', '♯': '♯ Sharp' };

export function ChordVariationsDialog({
  root,
  accidental,
  current,
  bass,
  onRoot,
  onAccidental,
  onBass,
  onPick,
  onOk,
  onCancel,
}: {
  root: Root;
  accidental: Accidental;
  current: string;
  bass?: Bass;
  onRoot(r: Root): void;
  onAccidental(a: Accidental): void;
  onBass(b: Bass | null): void;
  onPick(suffix: string): void;
  onOk(): void;
  onCancel(): void;
}) {
  const name = root + accidental;
  const slash = bass ? `/${bass.root}${bass.accidental ?? ''}` : '';
  return (
    <Overlay onClose={onCancel}>
      <div className="card chordCard">
        <h2>{name + current + slash}</h2>
        <div className="chordTop">
          <label className="chordRoot">
            <span className="label">Chord</span>
            <select value={root} aria-label="Chord letter" onChange={e => onRoot(e.target.value as Root)}>
              {ROOTS.map(r => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
          <div className="segmented" role="radiogroup" aria-label="Flat or sharp">
            {ACCIDENTALS.map(a => (
              <button key={a || 'none'} type="button" role="radio" aria-checked={a === accidental} className={a === accidental ? 'on' : undefined} onClick={() => onAccidental(a)}>
                {ACCIDENTAL_LABELS[a]}
              </button>
            ))}
          </div>
        </div>
        <div className="bassRow" role="radiogroup" aria-label="Bass note">
          <span className="label">Bass</span>
          <button type="button" role="radio" aria-checked={!bass} className={!bass ? 'on' : undefined} onClick={() => onBass(null)}>
            No bass
          </button>
          {ROOTS.map(r => (
            <button key={r} type="button" role="radio" aria-checked={bass?.root === r} className={bass?.root === r ? 'on' : undefined} onClick={() => onBass({ root: r, accidental: bass?.accidental })}>
              /{r}
            </button>
          ))}
        </div>
        {bass && (
          <div className="segmented" role="radiogroup" aria-label="Bass flat or sharp">
            {ACCIDENTALS.map(a => (
              <button key={a || 'none'} type="button" role="radio" aria-checked={(bass.accidental ?? '') === a} className={(bass.accidental ?? '') === a ? 'on' : undefined} onClick={() => onBass({ root: bass.root, accidental: a })}>
                {a ? `/${bass.root}${a}` : `/${bass.root}`}
              </button>
            ))}
          </div>
        )}
        <div className="numbers">
          {MENU_SUFFIXES.map(s => (
            <button key={s} type="button" className={s === current ? 'on' : undefined} onClick={() => onPick(s)}>
              {name + s}
            </button>
          ))}
        </div>
        <div className="actions">
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="btn primary" onClick={onOk}>
            OK
          </button>
        </div>
      </div>
    </Overlay>
  );
}

/** Options of one line: its number of bars, a time signature, and per bar the repeats and the volta. */
export function LineOptionsDialog({
  line,
  options,
  defaultBars,
  onSave,
  onCancel,
}: {
  line: number;
  options: LineOptions;
  defaultBars: number;
  onSave(o: LineOptions): void;
  onCancel(): void;
}) {
  const [bars, setBars] = useState(options.bars ?? defaultBars);
  const [time, setTime] = useState(options.time ?? '');
  const [key, setKey] = useState(options.key ?? 0);
  const [perBar, setPerBar] = useState<BarOptions[]>(options.bar ?? []);
  const bar = (i: number) => perBar[i] ?? {};
  // From the latest state, so two quick taps both count.
  const setBar = (i: number, change: BarOptions) =>
    setPerBar(prev => {
      const next = prev.slice();
      while (next.length <= i) next.push({});
      next[i] = { ...next[i], ...change };
      return next;
    });
  const save = () => onSave({ bars, time: time || undefined, key: key || undefined, bar: perBar.slice(0, bars) });
  return (
    <Overlay onClose={onCancel}>
      <div className="card lineCard">
        <h2>Line {line + 1}</h2>
        <div className="field">
          <span className="label">Bars in this line</span>
          <div className="stepper">
            <button type="button" aria-label="Fewer bars" disabled={bars <= MIN_BARS} onClick={() => setBars(clamp(bars - 1, MIN_BARS, MAX_BARS))}>−</button>
            <span aria-live="polite">{bars}</span>
            <button type="button" aria-label="More bars" disabled={bars >= MAX_BARS} onClick={() => setBars(clamp(bars + 1, MIN_BARS, MAX_BARS))}>+</button>
          </div>
        </div>
        <KeyField value={key} onChange={setKey} />
        <div className="field">
          <span className="label">Time signature</span>
          <div className="timeChoices" role="radiogroup" aria-label="Time signature">
            {['', ...TIME_SIGNATURES].map(t => (
              <button key={t || 'none'} type="button" role="radio" aria-checked={t === time} className={t === time ? 'on' : undefined} onClick={() => setTime(t)}>
                {t || 'None'}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <span className="label">Repeats and endings</span>
          <div className="barRows">
            {Array.from({ length: bars }, (_, i) => (
              <div className="barRow" key={i}>
                <span className="barName">Bar {i + 1}</span>
                <button type="button" aria-pressed={!!bar(i).repeatStart} className={bar(i).repeatStart ? 'on' : undefined} title="Start repeat" aria-label={`Bar ${i + 1} start repeat`} onClick={() => setBar(i, { repeatStart: !bar(i).repeatStart })}>
                  ‖:
                </button>
                <button type="button" aria-pressed={!!bar(i).repeatEnd} className={bar(i).repeatEnd ? 'on' : undefined} title="End repeat" aria-label={`Bar ${i + 1} end repeat`} onClick={() => setBar(i, { repeatEnd: !bar(i).repeatEnd })}>
                  :‖
                </button>
                <span className="voltas" role="radiogroup" aria-label={`Bar ${i + 1} ending`}>
                  {[0, ...Array.from({ length: MAX_VOLTA }, (_, v) => v + 1)].map(v => (
                    <button key={v} type="button" role="radio" aria-checked={(bar(i).volta ?? 0) === v} className={(bar(i).volta ?? 0) === v ? 'on' : undefined} onClick={() => setBar(i, { volta: v || undefined })}>
                      {v ? `${v}.` : '—'}
                    </button>
                  ))}
                </span>
              </div>
            ))}
          </div>
        </div>
        <div className="actions">
          <button type="button" className="btn" onClick={onCancel}>Cancel</button>
          <button type="button" className="btn primary" onClick={save}>Save</button>
        </div>
      </div>
    </Overlay>
  );
}

/** Transposing instruments: the music goes up by this interval for them. */
const INSTRUMENTS = [
  { name: 'B♭ instrument', short: 'M2' },
  { name: 'E♭ instrument', short: 'M6' },
  { name: 'F instrument', short: 'P5' },
];
/** The keys the "To key" choice offers, from 6 flats to 6 sharps. */
const KEYS = [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6];
const shortName = (fifths: number) => keyName(fifths).replace(' major', '');

/** Up or down by an interval, or to a key. It shows the key that results. */
export function TransposeDialog({ currentKey, handDrawn, onTranspose, onCancel }: { currentKey: number; handDrawn: number; onTranspose(iv: Interval): void; onCancel(): void }) {
  const [mode, setMode] = useState<'interval' | 'key'>('interval');
  const [up, setUp] = useState(true);
  const [short, setShort] = useState('M2');
  const [target, setTarget] = useState(currentKey);
  const [way, setWay] = useState<'shorter' | 'up' | 'down'>('shorter');
  const chosen = INTERVALS.find(i => i.short === short)!;
  const iv: Interval =
    mode === 'interval'
      ? { steps: up ? chosen.steps : -chosen.steps, semitones: up ? chosen.semitones : -chosen.semitones }
      : intervalBetweenKeys(currentKey, target, way === 'shorter' ? undefined : way);
  const result = transposeKey(currentKey, iv);
  const none = iv.semitones === 0 && iv.steps === 0;
  return (
    <Overlay onClose={onCancel}>
      <div className="card transposeCard">
        <h2>Transpose</h2>
        <div className="segmented" role="radiogroup" aria-label="Transpose by">
          {(['interval', 'key'] as const).map(m => (
            <button key={m} type="button" role="radio" aria-checked={mode === m} className={mode === m ? 'on' : undefined} onClick={() => setMode(m)}>
              {m === 'interval' ? 'By interval' : 'To key'}
            </button>
          ))}
        </div>
        {mode === 'interval' ? (
          <>
            <div className="segmented" role="radiogroup" aria-label="Direction">
              {[true, false].map(u => (
                <button key={String(u)} type="button" role="radio" aria-checked={up === u} className={up === u ? 'on' : undefined} onClick={() => setUp(u)}>
                  {u ? 'Up' : 'Down'}
                </button>
              ))}
            </div>
            <span className="label">Semitones</span>
            {/* Each number of semitones has its usual interval behind it (3 is a minor 3rd), which spells the notes. */}
            <div className="numbers semitones" role="radiogroup" aria-label="Semitones">
              {INTERVALS.map(i => (
                <button key={i.short} type="button" role="radio" aria-checked={short === i.short} className={short === i.short ? 'on' : undefined} title={i.name} onClick={() => setShort(i.short)}>
                  {i.semitones}
                </button>
              ))}
            </div>
            <div className="instruments">
              {INSTRUMENTS.map(ins => (
                <button
                  key={ins.name}
                  type="button"
                  className="btn"
                  onClick={() => {
                    setUp(true);
                    setShort(ins.short);
                  }}
                >
                  For {ins.name}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="numbers" role="radiogroup" aria-label="Key">
              {KEYS.map(k => (
                <button key={k} type="button" role="radio" aria-checked={target === k} className={target === k ? 'on' : undefined} onClick={() => setTarget(k)}>
                  {shortName(k)}
                </button>
              ))}
            </div>
            <div className="segmented" role="radiogroup" aria-label="Which way">
              {(['shorter', 'up', 'down'] as const).map(w => (
                <button key={w} type="button" role="radio" aria-checked={way === w} className={way === w ? 'on' : undefined} onClick={() => setWay(w)}>
                  {w === 'shorter' ? 'Shorter way' : w === 'up' ? 'Up' : 'Down'}
                </button>
              ))}
            </div>
          </>
        )}
        <p className="note" aria-live="polite">
          {mode === 'interval' && `${up ? 'Up' : 'Down'} ${chosen.semitones} semitone${chosen.semitones === 1 ? '' : 's'}: `}
          {keyName(currentKey)} → {keyName(result)}. Notes with their stems, beams and slurs, signs, chord names and key signatures move.
          {handDrawn > 0 && ` ${handDrawnText(handDrawn)} will not move.`}
        </p>
        <div className="actions">
          <button type="button" className="btn" onClick={onCancel}>Cancel</button>
          <button type="button" className="btn primary" disabled={none} onClick={() => onTranspose(iv)}>Transpose</button>
        </div>
      </div>
    </Overlay>
  );
}

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/**
 * The address that the QR code holds. In development the page address on the computer
 * is localhost, which an iPad cannot open, so the dev server supplies the computer's
 * address on the local network.
 */
function appAddress(): { address: string; localOnly: boolean } {
  if (__DEV_ADDRESS__) return { address: __DEV_ADDRESS__, localOnly: false };
  return { address: location.origin + location.pathname, localOnly: LOCAL_HOSTS.includes(location.hostname) };
}

export function QrDialog({ onClose }: { onClose(): void }) {
  const { address, localOnly } = appAddress();
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let live = true;
    // The QR library loads on first use, so it does not slow the start of the app.
    void import('qrcode').then(async QRCode => {
      if (!live || !canvas.current) return;
      await QRCode.toCanvas(canvas.current, address, { width: 440, margin: 2, errorCorrectionLevel: 'M' });
      // The library sets the size of the canvas in its style. The stylesheet owns the size on screen.
      canvas.current.style.width = canvas.current.style.height = '';
    });
    return () => {
      live = false;
    };
  }, [address]);

  return (
    <Overlay onClose={onClose}>
      <div className="card">
        <h2>Open on iPad</h2>
        <div id="qrBox"><canvas id="qrCanvas" ref={canvas} width={220} height={220} /></div>
        <div id="qrAddrText" className="selectable">{address}</div>
        {localOnly && (
          <p className="note center">
            This address works only on this computer. Start the app with <b>npm run dev</b> to get an address for the iPad.
          </p>
        )}
        <p className="note center">The code opens the app only. It does not transfer the score.</p>
        <div className="actions">
          <button type="button" className="btn primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </Overlay>
  );
}

/** A playlist's own actions. */
export function PlaylistMenuDialog({
  name,
  onAddScores,
  onRename,
  onDelete,
  onCancel,
}: {
  name: string;
  onAddScores(): void;
  onRename(): void;
  onDelete(): void;
  onCancel(): void;
}) {
  return (
    <Overlay onClose={onCancel}>
      <div className="card">
        <h2>{name}</h2>
        <div className="choices">
          <button type="button" className="btn primary" onClick={onAddScores}>Add scores…</button>
          <button type="button" className="btn" onClick={onRename}>Rename…</button>
          <button type="button" className="btn danger" onClick={onDelete}>Delete playlist</button>
        </div>
        <div className="actions">
          <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </Overlay>
  );
}

/** The playlists a score is in. Each tick puts it in or takes it out at once. */
export function ScorePlaylistsDialog({
  name,
  playlists,
  scoreId,
  onToggle,
  onNew,
  onClose,
}: {
  name: string;
  playlists: Playlist[];
  scoreId: string;
  onToggle(listId: string, member: boolean): void;
  onNew(): void;
  onClose(): void;
}) {
  return (
    <Overlay onClose={onClose}>
      <div className="card">
        <h2>Playlists</h2>
        <p className="note">Choose the playlists for “{name}”. A score can be in more than one.</p>
        {playlists.length > 0 ? (
          <div className="checks">
            {playlists.map(p => {
              const member = p.scoreIds.includes(scoreId);
              return (
                <label key={p.id} className={member ? 'check on' : 'check'}>
                  <input type="checkbox" checked={member} onChange={e => onToggle(p.id, e.target.checked)} />
                  <span>{p.name}</span>
                  <span className="count">{p.scoreIds.length}</span>
                </label>
              );
            })}
          </div>
        ) : (
          <p className="note">There are no playlists yet.</p>
        )}
        <div className="actions">
          <button type="button" className="btn" onClick={onNew}>New playlist…</button>
          <button type="button" className="btn primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </Overlay>
  );
}

/**
 * Picks several scores for a playlist: a search, and a tick for each score that is not in
 * it yet. The scores go to the end of the playlist in the order they were ticked.
 */
export function AddScoresDialog({ playlist, entries, onAdd, onCancel }: { playlist: Playlist; entries: Entry[]; onAdd(ids: string[]): void; onCancel(): void }) {
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const candidates = entries.filter(e => !playlist.scoreIds.includes(e.id));
  const shown = candidates.filter(e => matchesSearch(e.name, search));
  const toggle = (id: string, on: boolean) => setPicked(p => (on ? [...p, id] : p.filter(x => x !== id)));
  return (
    <Overlay onClose={onCancel}>
      <div className="card addScoresCard">
        <h2>Add to “{playlist.name}”</h2>
        {candidates.length > 0 ? (
          <>
            <input
              type="search"
              className="libSearch"
              placeholder="Search scores"
              aria-label="Search scores"
              enterKeyHint="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
            <div className="checks scroll">
              {shown.map(e => {
                const on = picked.includes(e.id);
                return (
                  <label key={e.id} className={on ? 'check on' : 'check'}>
                    <input type="checkbox" checked={on} onChange={ev => toggle(e.id, ev.target.checked)} />
                    <span>{e.name}</span>
                  </label>
                );
              })}
              {shown.length === 0 && <p className="note">No score name has “{search.trim()}” in it.</p>}
            </div>
          </>
        ) : (
          <p className="note">Every score is in this playlist already.</p>
        )}
        <div className="actions">
          <button type="button" className="btn" onClick={onCancel}>Cancel</button>
          <button type="button" className="btn primary" disabled={picked.length === 0} onClick={() => onAdd(picked)}>
            {picked.length === 1 ? 'Add 1 score' : picked.length ? `Add ${picked.length} scores` : 'Add'}
          </button>
        </div>
      </div>
    </Overlay>
  );
}
