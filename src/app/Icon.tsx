// Small inline line icons (16px, currentColor) so the UI needs no icon font.
const PATHS: Record<string, string> = {
  'chevron-right': 'M6 4l4 4-4 4',
  'chevron-down': 'M4 6l4 4 4-4',
  folder: 'M1.5 4.5v8a1 1 0 001 1h11a1 1 0 001-1v-6.5a1 1 0 00-1-1H8L6.5 3.5h-4a1 1 0 00-1 1z',
  'folder-open': 'M1.5 12.5v-8a1 1 0 011-1h4L8 5h5.5a1 1 0 011 1v1M1.5 12.5l2-5h12l-2 5.5h-11a1 1 0 01-1-.5z',
  'folder-plus': 'M1.5 4.5v8a1 1 0 001 1h11a1 1 0 001-1v-6.5a1 1 0 00-1-1H8L6.5 3.5h-4a1 1 0 00-1 1zM8 7.5v4M6 9.5h4',
  file: 'M3.5 1.5h6l3 3v10h-9zM9.5 1.5v3h3',
  markdown: 'M3.5 1.5h6l3 3v10h-9zM9.5 1.5v3h3M5 12V8.5l1.5 1.5L8 8.5V12M10 8.5V12M9 11l1 1 1-1',
  refresh: 'M13 8a5 5 0 11-1.5-3.5M13 2.5v2.5h-2.5',
  'arrow-up': 'M8 13.5V2.5M3.5 7L8 2.5 12.5 7',
  collapse: 'M2.5 2.5h11v11h-11zM5.5 8h5',
  sidebar: 'M1.5 2.5h13v11h-13zM6 2.5v11',
  fit: 'M2 5.5V2h3.5M10.5 2H14v3.5M14 10.5V14h-3.5M5.5 14H2v-3.5',
  close: 'M4 4l8 8M12 4l-8 8',
  plus: 'M8 3v10M3 8h10',
  split: 'M1.5 2.5h13v11h-13zM8 2.5v11',
  menu: 'M2.5 4h11M2.5 8h11M2.5 12h11',
  sun: 'M8 5a3 3 0 100 6 3 3 0 000-6zM8 1v1.5M8 13.5V15M1 8h1.5M13.5 8H15M3 3l1 1M12 12l1 1M3 13l1-1M12 4l1-1',
  moon: 'M13.5 9.5A5.5 5.5 0 016.5 2.5a5.5 5.5 0 107 7z',
  'theme-system': 'M2 3h12v8H2zM6 14h4M8 11v3M8 4.5v5a2.5 2.5 0 000-5z',
};

export function Icon({ name, className }: { name: keyof typeof PATHS | string; className?: string }) {
  return (
    <svg
      className={`icon${className ? ' ' + className : ''}`}
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
