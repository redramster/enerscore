import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { RowAction } from '../app/controller';
import { ACCIDENTALS, MENU_SUFFIXES, type Accidental } from '../chords';
import type { Entry } from '../library';
import { DEFAULT_BARS, MAX_BARS, MIN_BARS, type Arrangement } from '../model';
import type { Paper } from '../pdf';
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

export function NewScoreDialog({ onCreate, onCancel }: { onCreate(name: string, arrangement: Arrangement, bars: number): void; onCancel(): void }) {
  const [name, setName] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [arrangement, setArrangement] = useState<Arrangement>('single');
  const [bars, setBars] = useState(String(DEFAULT_BARS));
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
    onCreate(trimmed, arrangement, barsValue());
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
        <div className="actions">
          <button type="button" className="btn" onClick={onCancel}>Cancel</button>
          <button type="submit" className="btn primary">Create</button>
        </div>
      </form>
    </Overlay>
  );
}

export function RenameDialog({ initial, onRename, onCancel }: { initial: string; onRename(name: string): void; onCancel(): void }) {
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
        <h2>Rename score</h2>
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
          <button type="submit" className="btn primary">Rename</button>
        </div>
      </form>
    </Overlay>
  );
}

const ROW_ACTIONS: { action: RowAction; label: string; className?: string }[] = [
  { action: 'open', label: 'Open', className: 'primary' },
  { action: 'rename', label: 'Rename…' },
  { action: 'duplicate', label: 'Duplicate' },
  { action: 'export', label: 'Export score file' },
  { action: 'pdf', label: 'PDF…' },
  { action: 'delete', label: 'Delete', className: 'danger' },
];

export function RowDialog({ entry, onAction, onCancel }: { entry: Entry; onAction(action: RowAction): void; onCancel(): void }) {
  return (
    <Overlay onClose={onCancel}>
      <div className="card">
        <h2>{entry.name}</h2>
        <div className="choices">
          {ROW_ACTIONS.map(({ action, label, className }) => (
            <button key={action} type="button" className={`btn${className ? ` ${className}` : ''}`} onClick={() => onAction(action)}>
              {label}
            </button>
          ))}
          <button type="button" className="btn link" onClick={onCancel}>Cancel</button>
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
        <div className="choices">
          <button type="button" className="btn primary" onClick={() => onPaper('a4')}>A4</button>
          <button type="button" className="btn" onClick={() => onPaper('letter')}>Letter</button>
          <button type="button" className="btn link" onClick={onCancel}>Cancel</button>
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
        <div className="choices">
          <button type="button" className="btn danger" onClick={onRemove}>Remove page</button>
          <button type="button" className="btn link" onClick={onCancel}>Cancel</button>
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
  onAccidental,
  onPick,
  onCancel,
}: {
  root: string;
  accidental: Accidental;
  current: string;
  onAccidental(a: Accidental): void;
  onPick(suffix: string): void;
  onCancel(): void;
}) {
  const name = root + accidental;
  return (
    <Overlay onClose={onCancel}>
      <div className="card">
        <h2>{name + current}</h2>
        <div className="segmented" role="radiogroup" aria-label="Flat or sharp">
          {ACCIDENTALS.map(a => (
            <button key={a || 'none'} type="button" role="radio" aria-checked={a === accidental} className={a === accidental ? 'on' : undefined} onClick={() => onAccidental(a)}>
              {ACCIDENTAL_LABELS[a]}
            </button>
          ))}
        </div>
        <div className="numbers">
          {MENU_SUFFIXES.map(s => (
            <button key={s} type="button" className={s === current ? 'on' : undefined} onClick={() => onPick(s)}>
              {name + s}
            </button>
          ))}
        </div>
        <div className="choices">
          <button type="button" className="btn link" onClick={onCancel}>Cancel</button>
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
