// Hand-drawn 24px stroke icons, tuned to sit next to system text at 1.7 stroke.
const P: Record<string, string> = {
  note: 'M6 3.5h9l3.5 3.5v13.5H6z M14.5 3.5V7.5h4 M9 12h6 M9 15.5h6',
  folder: 'M3.5 7a1.5 1.5 0 0 1 1.5-1.5h4l2 2h8a1.5 1.5 0 0 1 1.5 1.5v8.5A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z',
  plus: 'M12 5v14 M5 12h14',
  compose: 'M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z M13.5 7.5l3 3',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13z M15.5 15.5L20 20',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  flag: 'M6 21V4 M6 4.5h10.5l-2 4 2 4H6',
  bell: 'M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 2H5z M10 20.5a2.2 2.2 0 0 0 4 0',
  calendar: 'M4.5 6.5h15v13h-15z M4.5 10.5h15 M8.5 4v4 M15.5 4v4',
  trash: 'M4.5 6.5h15 M9.5 6.5V4.5h5v2 M6.5 6.5l1 13.5h9l1-13.5 M10 10.5v6 M14 10.5v6',
  archive: 'M3.5 5h17v4h-17z M5 9v10.5h14V9 M10 13h4',
  pin: 'M9 4h6 M10 4v5.5L7 13h10l-3-3.5V4 M12 13v7',
  lock: 'M6.5 10.5h11v9.5h-11z M9 10.5V8a3 3 0 0 1 6 0v2.5',
  unlock: 'M6.5 10.5h11v9.5h-11z M9 10.5V8a3 3 0 0 1 5.8-1.1',
  scan: 'M4 8V4.5h3.5 M16.5 4.5H20V8 M20 16v3.5h-3.5 M7.5 19.5H4V16 M7.5 12h9',
  pen: 'M15 4.5l4.5 4.5L9 19.5H4.5V15z M12.5 7l4.5 4.5',
  mic: 'M12 3.5a3 3 0 0 1 3 3V12a3 3 0 0 1-6 0V6.5a3 3 0 0 1 3-3z M6 11.5a6 6 0 0 0 12 0 M12 17.5V21',
  clip: 'M16.5 8.5l-6.8 6.8a2.1 2.1 0 0 1-3-3l7.3-7.3a3.6 3.6 0 0 1 5.1 5.1l-7.6 7.6a5.1 5.1 0 0 1-7.2-7.2L11 3.8',
  checklist: 'M4 6.5l1.5 1.5 3-3 M4 13.5l1.5 1.5 3-3 M11.5 6.5h8.5 M11.5 13.5h8.5 M5 19.5h.01 M11.5 19.5h8.5',
  bullets: 'M5 6.5h.01 M5 12h.01 M5 17.5h.01 M9 6.5h11 M9 12h11 M9 17.5h11',
  numbers: 'M4 5h1.5v4 M4 9h3 M4 14.5a1.5 1.5 0 0 1 3 0c0 1.5-3 2-3 4h3 M10 6.5h10 M10 12h10 M10 17.5h10',
  table: 'M4 5h16v14H4z M4 10h16 M4 14.5h16 M10 5v14',
  text: 'M4 19L9 5h1l5 14 M5.8 14h7.4 M15.5 19l2.8-7h.4l2.8 7 M16.3 17h4.4',
  more: 'M5.5 12h.01 M12 12h.01 M18.5 12h.01',
  left: 'M14.5 5.5L8 12l6.5 6.5',
  right: 'M9.5 5.5L16 12l-6.5 6.5',
  down: 'M6 9.5l6 6 6-6',
  close: 'M6 6l12 12 M18 6L6 18',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M19.4 13.5l1.3 1-1.8 3.1-1.6-.5a7 7 0 0 1-1.7 1l-.3 1.7h-3.6l-.4-1.7a7 7 0 0 1-1.7-1l-1.6.5-1.8-3.1 1.3-1a7 7 0 0 1 0-2l-1.3-1 1.8-3.1 1.6.5a7 7 0 0 1 1.7-1l.4-1.7h3.6l.3 1.7a7 7 0 0 1 1.7 1l1.6-.5 1.8 3.1-1.3 1a7 7 0 0 1 0 2z',
  grid: 'M4.5 4.5h6v6h-6z M13.5 4.5h6v6h-6z M4.5 13.5h6v6h-6z M13.5 13.5h6v6h-6z',
  rows: 'M4.5 5h15 M4.5 10h15 M4.5 15h15 M4.5 20h9',
  tag: 'M4 4.5h7.5l8.5 8.5-7 7-8.5-8.5z M8 8.5h.01',
  heart: 'M12 19.5s-7.5-4.4-7.5-9.7A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6c0 5.3-7.5 9.7-7.5 9.7z',
  share: 'M12 15V3.5 M7.5 8L12 3.5 16.5 8 M5 12v7.5h14V12',
  undo: 'M9 14.5L4.5 10 9 5.5 M4.5 10h10a5 5 0 0 1 0 10H11',
  redo: 'M15 14.5L19.5 10 15 5.5 M19.5 10h-10a5 5 0 0 0 0 10H13',
  eraser: 'M8.5 19.5h11 M4.5 15.5l9-9a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L12 18H7z',
  marker: 'M14 4.5l5.5 5.5-8 8H6v-5.5z M4.5 20h8',
  highlighter: 'M9 15.5l-3.5 3.5h6 M8.5 13l6.5-8.5 4.5 3.5-6.5 8.5z M8.5 13l4.5 3.5',
  sun: 'M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9z M12 2.5v2 M12 19.5v2 M2.5 12h2 M19.5 12h2 M5.3 5.3l1.4 1.4 M17.3 17.3l1.4 1.4 M5.3 18.7l1.4-1.4 M17.3 6.7l1.4-1.4',
  moon: 'M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10z',
  message: 'M4.5 19.5l1.3-3.6A7.5 7.5 0 1 1 8.6 18.6z',
  pulse: 'M3.5 12h4l2-5 4 10 2-5h5',
  send: 'M12 19V5 M6 11l6-6 6 6',
  stop: 'M7 7h10v10H7z',
  play: 'M8 5.5v13l10.5-6.5z',
  pause: 'M8 5.5v13 M16 5.5v13',
  image: 'M4 5h16v14H4z M4 16l4.5-4.5 4 4 2.5-2.5 5 5 M15.5 9.5h.01',
  file: 'M6 3.5h8l4 4v13H6z M14 3.5v4h4',
  clock: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17z M12 7.5V12l3 2',
  repeat: 'M17 3.5l3 3-3 3 M20 6.5H8a4 4 0 0 0-4 4v1 M7 20.5l-3-3 3-3 M4 17.5h12a4 4 0 0 0 4-4v-1',
  inbox: 'M3.5 13l2.5-8h12l2.5 8v6.5h-17z M3.5 13h5l1 2.5h5l1-2.5h5',
  palette: 'M12 20.5a8.5 8.5 0 1 1 8.5-8.5c0 2-1.5 3-3 3h-2a1.8 1.8 0 0 0-1.3 3c.6.7 0 2.5-2.2 2.5z M7.5 11h.01 M10 7.5h.01 M14.5 7.5h.01',
  download: 'M12 3.5V15 M7.5 10.5L12 15l4.5-4.5 M5 19.5h14',
  gift: 'M4.5 9.5h15v3h-15z M5.5 12.5h13v7.5h-13z M12 9.5v10.5 M12 9.5S10.5 5 8.5 5.5 7 8.5 12 9.5z M12 9.5s1.5-4.5 3.5-4 1.5 3-3.5 4z',
  copy: 'M8.5 8.5h11v11h-11z M15.5 8.5v-4h-11v11h4',
  sparkle: 'M12 4v4 M12 16v4 M4 12h4 M16 12h4',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1 M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  hand: 'M8 13V6.5a1.5 1.5 0 0 1 3 0V12 M11 11V4.5a1.5 1.5 0 0 1 3 0V11 M14 11V6a1.5 1.5 0 0 1 3 0v7c0 4-2.5 7-6 7-2.5 0-4-1.5-5.5-4L4 12.5a1.5 1.5 0 0 1 2.6-1.5L8 13',
  sigma: 'M17.5 5h-11l6 7-6 7h11',
};

export type IconName = keyof typeof P;

export function Icon({ name, size = 20, className, strokeWidth = 1.7 }: { name: IconName; size?: number; className?: string; strokeWidth?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth}
      strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true" focusable="false">
      <path d={P[name]} />
    </svg>
  );
}
