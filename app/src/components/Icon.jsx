import React from 'react';

// One stroke, one optical size. Inline vectors stay crisp on every TV and avoid
// platform-dependent emoji glyphs or an icon font download during startup.
const paths = {
  more: 'M5 11a1 1 0 1 0 0 2a1 1 0 1 0 0-2M12 11a1 1 0 1 0 0 2a1 1 0 1 0 0-2M19 11a1 1 0 1 0 0 2a1 1 0 1 0 0-2',
  search: 'M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  home: 'M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z',
  hot: 'M12 2c2 5 7 6 7 12a7 7 0 0 1-14 0c0-3 2-5 3-7 0 4 2 5 3 5 2-3 2-6 1-10Z',
  live: 'M3 5h18v13H3ZM9 22h6M10 9l5 3-5 3Z',
  follow: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21v-2a8 8 0 0 1 16 0v2',
  star: 'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z',
  game: 'M7 6h10c3 0 4 3 5 10 0 3-2 4-4 2l-3-3H9l-3 3c-2 2-4 1-4-2 1-7 2-10 5-10ZM7 9v5M4.5 11.5h5M16 10h.1M19 13h.1',
  tv: 'M4 6h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2ZM7 2l3 4M17 2l-3 4M8 11v4M16 11v4',
  music: 'M9 18V5l12-3v13M9 18a3 3 0 1 1-3-3c2 0 3 1 3 3M21 15a3 3 0 1 1-3-3c2 0 3 1 3 3',
  book: 'M12 5v16M12 5C9 3 5 3 2 4v16c3-1 7-1 10 1 3-2 7-2 10-1V4c-3-1-7-1-10 1Z',
  smile: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M8 9h.1M16 9h.1M7 14c2 5 8 5 10 0',
  remix: 'M3 7h3c5 0 7 10 12 10h3M17 13l4 4-4 4M3 17h3c2 0 3-2 4-4M14 7c1-1 2 0 4 0h3M17 3l4 4-4 4',
  dance: 'M15 4a2 2 0 1 1-4 0 2 2 0 1 1 4 0M3 9l5 2 5-2 4-1 4-5M13 9l-2 5-7 6M11 14l7-1-1 8',
  film: 'M3 9l18-3-1-4L2 5Zm0 0h18v10q0 2-2 2H5q-2 0-2-2ZM7 4l3 4M13 3l3 4M10 12l5 3-5 3Z',
  chip: 'M7 5h10q2 0 2 2v10q0 2-2 2H7q-2 0-2-2V7q0-2 2-2ZM9 9h6v6H9ZM9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3',
  food: 'M2 11h20a10 10 0 0 1-20 0ZM7 21h10M7 8c-2-2 2-3 0-5M12 8c-2-2 2-4 0-6M17 8c-2-2 2-3 0-5',
  car: 'M3 11l2-5q1-2 3-2h8q2 0 3 2l2 5v7H3Zm0 0h18M4 18v2h3v-2M17 18v2h3v-2M6 14h2M16 14h2',
  fashion: 'M9 3a3 3 0 0 0 6 0l4 1 3 5-4 3-1-2v11H7V10l-1 2-4-3 3-5Z',
  ball: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2v20M5 5q6 7 0 14M19 5q-6 7 0 14',
  paw: 'M12 11c4 0 9 9 5 10-2 1-3-1-5-1s-3 2-5 1c-4-1 1-10 5-10ZM11 5a2 2.6 0 1 1-4 0 2 2.6 0 1 1 4 0M17 5a2 2.6 0 1 1-4 0 2 2.6 0 1 1 4 0M6 10a1.7 2.3 0 1 1-3.4 0 1.7 2.3 0 1 1 3.4 0M21.4 10a1.7 2.3 0 1 1-3.4 0 1.7 2.3 0 1 1 3.4 0',
  news: 'M17 8h4v10a2 2 0 0 1-4 0V4H3v14q0 2 2 2h14M6 8h8M6 12h8M6 16h4',
  theater: 'M3 4h18v16H3ZM10 4q0 7-7 9 4 1 4 7M14 4q0 7 7 9-4 1-4 7M3 8h18',
  camera: 'M5 7h3l2-3h5l2 3h2q3 0 3 3v8q0 2-3 2H5q-3 0-3-2v-8q0-3 3-3ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0M18.5 10h.1',
  palette: 'M12 3a9 9 0 0 0 0 18c4 0 0-4 2-6s7 1 7-4c0-4-4-8-9-8ZM7 11h.3M10 7.5h.3M15 7.5h.3M8 15h.3',
  ai: 'M7 7h10q3 0 3 3v7q0 3-3 3H7q-3 0-3-3v-7q0-3 3-3ZM12 7V3M10 3h4M2 12v3M22 12v3M9 11v2M15 11v2M10 16h4',
  house: 'M2 21h20M4 21V3h10v18M14 9h6v12M8 7h2M8 11h2M8 21v-5h2v5M17 13v.2M17 17v.2',
  mountain: 'M2 20 11 4l5 9 2-3 4 10ZM7 11l2 2 2-2 2 2 2-2M16 13l-3 5',
  dumbbell: 'M5 6h3v12H5ZM16 6h3v12h-3ZM8 12h8M2 9v6M22 9v6M2 12h3M19 12h3',
  scissors: 'M9 6a3 3 0 1 1-6 0 3 3 0 1 1 6 0M9 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0M8 8l13 11M8 16 21 5',
  travel: 'M7 6h10q3 0 3 3v8q0 3-3 3H7q-3 0-3-3V9q0-3 3-3ZM9 6V2h6v4M9 10v6M15 10v6M8 20v2M16 20v2',
  leaf: 'M12 21v-6Q12 7 3 7q0 8 9 8ZM12 13q0-10 9-10 0 10-9 10ZM6 21h12',
  family: 'M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M2 20v-1a6 6 0 0 1 12 0v1M21 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0M16 16q6-1 6 4',
  health: 'M7 3h10q4 0 4 4v10q0 4-4 4H7q-4 0-4-4V7q0-4 4-4ZM12 7v10M7 12h10',
  heart: 'M12 21C8 17 2 13 2 8a5 5 0 0 1 10 0 5 5 0 0 1 10 0c0 5-6 9-10 13Z',
  hobby: 'M2 10 22 3l-7 18-4-7ZM11 14 22 3M7 14l-4 4M9 17l-3 4',
  bulb: 'M9 17q0-2-2-4a7 7 0 1 1 10 0q-2 2-2 4ZM12 17v-6l-2-2M12 11l2-2M9 21h6',
  moon: 'M10 3a9 9 0 1 0 11 11A8 8 0 0 1 10 3ZM18 2q0 4 4 4-4 0-4 4 0-4-4-4 4 0 4-4Z',
  history: 'M3 3v6h6M3 9a9 9 0 1 1 0 6M12 7v6l4 2',
  settings: 'M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8M10 2h4l1 3 3 1 3-1 2 4-2 2v3l2 2-2 4-3-1-3 1-1 3h-4l-1-3-3-1-3 1-2-4 2-2v-3L1 9l2-4 3 1 3-1Z',
  refresh: 'M20 7A9 9 0 1 0 21 15M21 2v6h-6',
  play: 'M7 3l14 9-14 9Z',
  prev: 'M5 4v16M19 4L7 12l12 8Z',
  next: 'M19 4v16M5 4l12 8-12 8Z',
  pause: 'M7 4v16M17 4v16',
  like: 'M8 10l5-8c3 0 3 3 2 7h5c2 0 2 2 1 5l-2 7H8ZM3 10h5v11H3Z',
  later: 'M12 3a9 9 0 1 1-9 9M12 7v5l3 2M2 5h6M5 2v6',
  danmaku: 'M2 4h20v14H9l-5 4v-4H2ZM6 9h6M16 9h2M6 13h3M13 13h5',
  subtitle: 'M3 4h18v16H3ZM6 9h4M14 9h4M6 14h3M12 14h6',
  comments: 'M3 3h18v14H10l-6 5v-5H3ZM7 8h10M7 12h6',
  speed: 'M3 18a10 10 0 1 1 18 0M12 13l5-6M6 17h12',
  quality: 'M3 4h18v16H3ZM7 8v8M11 8v8M7 12h4M15 8h3v8h-3',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  trash: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7',
};

export default function Icon({ name, size = 24, className = '' }) {
  return <svg className={`tv-icon ${className}`} width={size} height={size} viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d={paths[name] || paths.tv} />
  </svg>;
}
