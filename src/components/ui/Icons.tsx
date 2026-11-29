/**
 * Icon set of the interface: simple outline icons drawn on a 24x24 grid.
 * Every icon inherits the current text colour and is hidden from assistive technologies
 * (the surrounding control carries the accessible name).
 */

interface IconProps {
  className?: string;
}

function makeIcon(paths: string[]) {
  return function Icon({ className = "h-4 w-4" }: IconProps) {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={className}
      >
        {paths.map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
    );
  };
}

export const CheckIcon = makeIcon(["M5 12.5l4.5 4.5L19 7.5"]);
export const CloseIcon = makeIcon(["M6 6l12 12", "M18 6L6 18"]);
export const ChevronRightIcon = makeIcon(["M9 6l6 6-6 6"]);
export const ExternalIcon = makeIcon(["M14 4h6v6", "M20 4l-9 9", "M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5"]);
export const CopyIcon = makeIcon(["M9 9h10v11H9z", "M5 15V4h10"]);

/** GitHub mark (Octicons "mark-github", MIT): a filled glyph, unlike the outline icons above. */
export function GithubIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}
export const RefreshIcon = makeIcon([
  "M20 11a8 8 0 00-14.3-4.5L4 8.5",
  "M4 4v4.5h4.5",
  "M4 13a8 8 0 0014.3 4.5l1.7-2",
  "M20 20v-4.5h-4.5",
]);
export const GearIcon = makeIcon([
  "M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28Z",
  "M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
]);
export const TerminalIcon = makeIcon(["M4 5h16v14H4z", "M8 10l3 2-3 2", "M13 15h3"]);
export const DocumentIcon = makeIcon(["M7 3h7l4 4v14H7z", "M14 3v4h4", "M10 12h5", "M10 16h5"]);
export const LibraryIcon = makeIcon(["M5 4h3v16H5z", "M10 4h3v16h-3z", "M15.5 5.5l3-.8 3.2 14.6-3 .8z"]);
export const TrophyIcon = makeIcon([
  "M8 4h8v5a4 4 0 01-8 0V4z",
  "M8 6H5v1a3 3 0 003 3",
  "M16 6h3v1a3 3 0 01-3 3",
  "M12 13v4",
  "M9 20h6",
  "M10 17h4",
]);
export const LayersIcon = makeIcon(["M12 3l9 5-9 5-9-5 9-5z", "M3 11.5l9 5 9-5", "M3 15.5l9 5 9-5"]);
export const UsersIcon = makeIcon([
  "M9 11a3 3 0 100-6 3 3 0 000 6z",
  "M3 19a6 6 0 0112 0",
  "M16.5 11a2.5 2.5 0 100-5",
  "M17 14.2A5 5 0 0121 19",
]);
export const BoltIcon = makeIcon(["M13 3L5 13.5h6L10 21l8-10.5h-6L13 3z"]);
export const SlidersIcon = makeIcon([
  "M4 7h8",
  "M18 7h2",
  "M4 17h2",
  "M12 17h8",
  "M12 7m-2 0a2 2 0 104 0 2 2 0 10-4 0",
  "M8 17m-2 0a2 2 0 104 0 2 2 0 10-4 0",
]);
export const ShieldIcon = makeIcon(["M12 3l7 3v5c0 4.5-3 8-7 9.5C8 19 5 15.5 5 11V6l7-3z", "M9 12l2 2 4-4"]);

export function SpinnerIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={`animate-spin ${className}`}>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth={3} className="opacity-25" />
      <path d="M21 12a9 9 0 00-9-9" stroke="currentColor" strokeWidth={3} strokeLinecap="round" />
    </svg>
  );
}

/** Steam logo (brand glyph, filled). */
export function SteamIcon({ className = "h-5 w-5" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M11.979 0C5.678 0 .511 4.86.022 11.037l6.432 2.658c.545-.371 1.203-.59 1.912-.59.063 0 .125.004.188.006l2.861-4.142V8.91c0-2.495 2.028-4.524 4.524-4.524 2.494 0 4.524 2.031 4.524 4.527s-2.03 4.525-4.524 4.525h-.105l-4.076 2.911c0 .052.004.105.004.159 0 1.875-1.515 3.396-3.39 3.396-1.635 0-3.016-1.173-3.331-2.718L.436 15.27C1.862 20.307 6.486 24 11.979 24c6.627 0 11.999-5.373 11.999-12S18.606 0 11.979 0zM7.54 18.21l-1.473-.61c.262.543.714.999 1.314 1.25 1.297.539 2.793-.076 3.332-1.375.263-.63.264-1.319.005-1.949s-.75-1.121-1.377-1.383c-.624-.26-1.29-.249-1.878-.03l1.523.63c.956.4 1.409 1.497 1.009 2.455-.397.957-1.494 1.41-2.455 1.012zm11.415-9.303c0-1.662-1.353-3.015-3.015-3.015-1.665 0-3.015 1.353-3.015 3.015 0 1.665 1.35 3.015 3.015 3.015 1.663 0 3.015-1.35 3.015-3.015zm-5.273.005c0-1.252 1.013-2.266 2.265-2.266 1.249 0 2.266 1.014 2.266 2.266 0 1.251-1.017 2.265-2.266 2.265-1.253 0-2.265-1.014-2.265-2.265z" />
    </svg>
  );
}
