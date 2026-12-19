import Link from "next/link";
import type { ReactNode } from "react";

const paths = {
  spark: "M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4L12 2Z",
  send: "m22 2-7 20-4-9-9-4 20-7ZM22 2 11 13",
  pen: "m3 21 4.5-1 12-12a2.1 2.1 0 0 0-3-3l-12 12L3 21Zm11-14 3 3",
  eraser: "m7 20-4-4a2 2 0 0 1 0-2.8l8.5-8.5a2 2 0 0 1 2.8 0l5 5a2 2 0 0 1 0 2.8L12 20H7Zm1-12 8 8m-4 4h9",
  bucket: "m4 12 7-7 7 7-7 7a2 2 0 0 1-3 0l-4-4a2 2 0 0 1 0-3Zm-1 1h15M8 2l5 5m7 7c0 0-2 2.5-2 4a2 2 0 0 0 4 0c0-1.5-2-4-2-4Z",
  undo: "m8 6-5 5 5 5m-5-5h12a5 5 0 0 1 0 10",
  redo: "m16 6 5 5-5 5m5-5H9a5 5 0 0 0 0 10",
  trash: "M3 6h18M9 6V3h6v3m4 0-1 15H6L5 6m5 4v7m4-7v7",
  screen: "M3 4h18v13H3zM8 21h8m-4-4v4",
  arrow: "M4 12h15m-6-6 6 6-6 6",
  external: "M7 17 17 7M7 7h10v10",
  qr: "M3 3h6v6H3zm12 0h6v6h-6zM3 15h6v6H3zm12 0h3v3h3v3h-6v-6zm6 0v1",
  close: "m6 6 12 12M6 18 18 6",
  expand: "M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6",
  focus: "M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5m-4-12a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
  pause: "M9 5v14m6-14v14",
  play: "m8 5 12 7-12 7V5Z",
  check: "m5 12 4 4L19 6",
  chevronDown: "m6 9 6 6 6-6",
  menu: "M4 6h16M4 12h16M4 18h16",
} as const;

export function Icon({ name, size = 19, paint }: { name: keyof typeof paths; size?: number; paint?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {name === "bucket" && paint && <path d="M3.4 13h13.5l-5.9 6a2 2 0 0 1-3 0l-4-4a2 2 0 0 1-.6-2ZM20 14s-2 2.5-2 4a2 2 0 0 0 4 0c0-1.5-2-4-2-4Z" fill={paint} stroke="none" />}
      <path d={paths[name]} />
    </svg>
  );
}

export function Header({ children }: { children: ReactNode }) {
  return (
    <header className="site-header">
      <div className="header-inner">
        <Link href="/" className="wordmark">
          <span className="brand-mark"><Icon name="spark" size={23} /></span>
          Doodle<span>Verse</span>
        </Link>
        <nav aria-label="Event navigation">{children}</nav>
      </div>
    </header>
  );
}
