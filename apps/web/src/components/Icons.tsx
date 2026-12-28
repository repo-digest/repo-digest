// Guild-themed line icons. Decorative: they always sit next to a text label, so they're hidden from assistive tech.
import type { ReactNode, SVGProps } from 'react';

function Icon({
  children,
  ...props
}: SVGProps<SVGSVGElement> & { children: ReactNode }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  );
}

/** Quest scroll: today's board. */
export const ScrollIcon = () => (
  <Icon>
    <path d="M19 17V5a2 2 0 0 0-2-2H4" />
    <path d="M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3" />
  </Icon>
);

/** Treasure chest: the saved hoard. */
export const ChestIcon = () => (
  <Icon>
    <path d="M4 11V9a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v2" />
    <rect x="4" y="11" width="16" height="9" rx="1" />
    <rect x="10.5" y="9.5" width="3" height="4" rx="0.5" />
    <path d="M8 5v6M16 5v6" />
  </Icon>
);

/** Guild pennant: your tags. */
export const BannerIcon = () => (
  <Icon>
    <path d="M6 21V3" />
    <path d="M6 4h12l-3 4 3 4H6" />
  </Icon>
);

/** Field notes: the lessons. */
export const NotesIcon = () => (
  <Icon>
    <path d="M12 6.5C10 5 7 4.5 3 4.5v14c4 0 7 .5 9 2 2-1.5 5-2 9-2v-14c-4 0-7 .5-9 2z" />
    <path d="M12 6.5v14" />
  </Icon>
);

/** Guild crest: a shield with a sword. */
export const CrestIcon = () => (
  <Icon>
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    <path d="M12 5.5l1 1.5v6h-2V7z" />
    <path d="M9 13h6M12 13v3M11 17.25h2" />
  </Icon>
);

export const SkipIcon = () => (
  <Icon>
    <path d="M18 6 6 18M6 6l12 12" />
  </Icon>
);

export const SaveIcon = () => (
  <Icon>
    <path d="M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
  </Icon>
);

export const UndoIcon = () => (
  <Icon>
    <path d="M9 14 4 9l5-5" />
    <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
  </Icon>
);

export const ExternalIcon = () => (
  <Icon>
    <path d="M15 3h6v6M10 14 21 3" />
    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
  </Icon>
);

/** Four-point sparkle: the wildcard's magic. */
export const SparkleIcon = () => (
  <Icon fill="currentColor" stroke="none">
    <path d="M12 1.5l2.4 8.1 8.1 2.4-8.1 2.4-2.4 8.1-2.4-8.1L1.5 12l8.1-2.4z" />
  </Icon>
);

/** Ale tankard: the board is clear, time for the tavern. */
export const TankardIcon = () => (
  <Icon strokeWidth={1.5}>
    <path d="M5 8h10v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z" />
    <path d="M15 10h2.5a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H15" />
    <path d="M4.5 8a2.5 2.5 0 0 1 1.8-4.2A3 3 0 0 1 11 3a2.6 2.6 0 0 1 4.5 2.5A1.6 1.6 0 0 1 15 8" />
    <path d="M8.5 12v6M11.5 12v6" />
  </Icon>
);

export const CoinIcon = () => (
  <Icon>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7.5l1.3 3 3.2.3-2.4 2.1.7 3.1L12 14.4 9.2 16l.7-3.1-2.4-2.1 3.2-.3z" />
  </Icon>
);

export const MoreIcon = () => (
  <Icon strokeWidth={3}>
    <path d="M12 5v.01M12 12v.01M12 19v.01" />
  </Icon>
);

export const SearchIcon = () => (
  <Icon>
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="M15.5 15.5 21 21" />
  </Icon>
);

export const ChevronIcon = () => (
  <Icon>
    <path d="m6 9 6 6 6-6" />
  </Icon>
);
