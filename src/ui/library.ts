import { exportState, type Entry } from '../library';
import { $ } from './dom';

export type LibraryHost = {
  open(entry: Entry): void;
  more(entry: Entry): void;
};

const EXPORT_NOTE = { never: 'Not exported', stale: 'Changed since export', current: 'Exported' } as const;

function details(entry: Entry): string {
  const when = new Date(entry.updatedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  const staves = entry.arrangement === 'piano' ? 'Piano' : '1 stave';
  return `${staves} · ${entry.pages} ${entry.pages === 1 ? 'page' : 'pages'} · ${when}`;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

/** Draws the list of scores on the library screen. */
export function renderLibrary(entries: Entry[], host: LibraryHost): void {
  $('libEmpty').hidden = entries.length > 0;
  $('libList').replaceChildren(
    ...entries.map(entry => {
      const state = exportState(entry);
      const main = el('button', 'rowMain');
      main.type = 'button';
      main.append(el('span', 'rowName', entry.name), el('span', 'rowSub', details(entry)));
      main.addEventListener('click', () => host.open(entry));

      const more = el('button', 'tb rowMore', '⋯');
      more.type = 'button';
      more.setAttribute('aria-label', `More actions for ${entry.name}`);
      more.addEventListener('click', () => host.more(entry));

      const row = el('div', 'row');
      row.append(main, el('span', `rowState ${state}`, EXPORT_NOTE[state]), more);
      return row;
    }),
  );
}
