import type { ReactNode } from "react";

// 24x24 line icons, drawn for this project. Sized by the font size around them (1em).
const sw = { strokeWidth: 3.6 };
const fill = { fill: "currentColor" };
const PATHS = {
  mic: <path d="M9 9v2a3 3 0 0 0 5 2M15 9V6a3 3 0 0 0-6 0M5 11a7 7 0 0 0 11 5M19 11a7 7 0 0 1-.6 2.8M12 18v3M3 3l18 18" />,
  rec: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="3.5" {...fill} />
    </>
  ),
  term: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M7 9l3 3-3 3M13 15h4" />
    </>
  ),
  chip: (
    <>
      <rect x="7" y="7" width="10" height="10" rx="1" />
      <path d="M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4" />
    </>
  ),
  cam: (
    <>
      <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
      <circle cx="12" cy="13" r="3.5" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  moon: <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />,
  power: <path d="M12 3v9M6.5 6.5a8 8 0 1 0 11 0" />,
  prev: (
    <>
      <path d="M19 5v14L8 12z" {...fill} />
      <path d="M5 5v14" />
    </>
  ),
  next: (
    <>
      <path d="M5 5v14l11-7z" {...fill} />
      <path d="M19 5v14" />
    </>
  ),
  pause: <path d="M8 5v14M16 5v14" {...sw} />,
  play: <path d="M8 5v14l11-7z" {...fill} />,
  skip: <path d="M6 5v14l10-7zM18 5v14" />,
  stop: <rect x="6" y="6" width="12" height="12" rx="2" {...fill} />,
  reset: <path d="M4 12a8 8 0 1 0 2.5-5.8M4 4v5h5" />,
  vol: <path d="M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7" />,
  pc: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
    </>
  ),
  alert: <path d="M12 4L2.5 20h19zM12 10v4.5M12 17.2v.3" strokeWidth={2.2} />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" strokeWidth={2.6} />,
  settings: (
    <>
      <path d="M10.3 5.0L10.5 2.5L13.5 2.5L13.7 5.0L15.7 5.8L17.6 4.2L19.8 6.4L18.2 8.3L19.0 10.3L21.5 10.5L21.5 13.5L19.0 13.7L18.2 15.7L19.8 17.6L17.6 19.8L15.7 18.2L13.7 19.0L13.5 21.5L10.5 21.5L10.3 19.0L8.3 18.2L6.4 19.8L4.2 17.6L5.8 15.7L5.0 13.7L2.5 13.5L2.5 10.5L5.0 10.3L5.8 8.3L4.2 6.4L6.4 4.2L8.3 5.8z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

export function Icon({ name, className = "" }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`size-[1em] flex-none fill-none stroke-current ${className}`}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {PATHS[name]}
    </svg>
  );
}
