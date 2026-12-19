import type { ReactNode } from 'react';

const icon = (body: ReactNode) => <svg viewBox="0 0 24 24" aria-hidden="true">{body}</svg>;
const pen = (width: number) => icon(<path strokeWidth={width} d="M4 16c3-9 5-9 7-3s4 5 9-5" />);

export const Icons = {
  pens: [pen(1.1), pen(2.3), pen(3.8)],
  erasers: [3, 5.5, 8.5].map(r => icon(<circle cx="12" cy="12" r={r} strokeWidth={1.6} />)),
  transpose: icon(<path d="M7 20V5M3.5 8.5L7 5l3.5 3.5M17 4v15M13.5 15.5L17 19l3.5-3.5" />),
  expand: icon(<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />),
  collapse: icon(<path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" />),
  more: icon(<><circle cx="5.5" cy="12" r="2.1" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="2.1" fill="currentColor" stroke="none" /><circle cx="18.5" cy="12" r="2.1" fill="currentColor" stroke="none" /></>),
  notes: icon(
    <>
      <ellipse cx="6.5" cy="18" rx="2.8" ry="2.1" fill="currentColor" stroke="none" />
      <ellipse cx="17.5" cy="16" rx="2.8" ry="2.1" fill="currentColor" stroke="none" />
      <path d="M9.2 18V6.2M20.2 16V4.2" />
      <path d="M9.2 6.2l11-2" strokeWidth={3} strokeLinecap="butt" />
    </>,
  ),
  staff: icon(<path d="M3 5.5h18M3 9h18M3 12.5h18M3 16h18M3 19.5h18" />),
  text: icon(<><path d="M5 7V4.5h14V7" /><path d="M12 4.5v15" /><path d="M9 19.5h6" /></>),
  eraser: icon(<><path d="M14.5 4.5l5 5-9 9h-4L3.5 15.5z" /><path d="M9 10l5 5" /><path d="M10.5 18.5H20" /></>),
  undo: icon(<><path d="M8 5L3 10l5 5" /><path d="M3 10h11a5 5 0 0 1 0 10h-3" /></>),
  redo: icon(<><path d="M16 5l5 5-5 5" /><path d="M21 10H10a5 5 0 0 0 0 10h3" /></>),
  prev: icon(<path d="M15 5l-7 7 7 7" />),
  next: icon(<path d="M9 5l7 7-7 7" />),
  grip: icon(<>{[7, 12, 17].flatMap(y => [9.5, 14.5].map(x => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.5" fill="currentColor" stroke="none" />))}</>),
  /** Previous and next piece: a bar and a triangle, as on a music player. */
  prevPiece: icon(<><path d="M6.5 5.5v13" /><path d="M18 6.5v11l-8.5-5.5z" /></>),
  nextPiece: icon(<><path d="M17.5 5.5v13" /><path d="M6 6.5v11l8.5-5.5z" /></>),
  addPage: icon(<><path d="M6 3h8l4 4v14H6z" /><path d="M12 10.5v6M9 13.5h6" /></>),
  removePage: icon(<><path d="M6 3h8l4 4v14H6z" /><path d="M9 13.5h6" /></>),
  qr: icon(<><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><path d="M14 14h2v2M20 14v2M14 20h2M18 18h2v2" /></>),
  /** A cloud with an arrow up: save a version in Google Drive. */
  save: icon(<><path d="M7 18.5h10.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.3 10.1 4.2 4.2 0 0 0 7 18.5z" /><path d="M12 16.5v-5M9.5 14L12 11.5l2.5 2.5" /></>),
  sync: icon(<><path d="M20 11a8 8 0 0 0-14.3-4.9L4 8" /><path d="M4 4v4h4" /><path d="M4 13a8 8 0 0 0 14.3 4.9L20 16" /><path d="M20 20v-4h-4" /></>),
  person: icon(<><circle cx="12" cy="8.5" r="3.5" /><path d="M5 20c1.2-3.6 3.8-5.4 7-5.4s5.8 1.8 7 5.4" /></>),
  signOut: icon(<><path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" /><path d="M10 8l-4 4 4 4M6 12h10" /></>),
};
