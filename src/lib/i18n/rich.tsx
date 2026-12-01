import type { ReactNode } from "react";

interface RichOptions {
  linkClassName?: string;
  boldClassName?: string;
  codeClassName?: string;
}

const TOKEN = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;

/**
 * Turns the light markup of the dictionaries into elements: **bold**, `code` and [label](url).
 * Only these three forms are interpreted; anything else is plain text, so a translation cannot inject markup.
 */
export function rich(text: string, { linkClassName, boldClassName, codeClassName }: RichOptions = {}): ReactNode[] {
  return text.split(TOKEN).map((part, index) => {
    if (part.startsWith("**")) return <b key={index} className={boldClassName ?? "font-medium"}>{part.slice(2, -2)}</b>;
    if (part.startsWith("`")) return <code key={index} className={codeClassName}>{part.slice(1, -1)}</code>;
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (link) {
      return (
        <a key={index} href={link[2]} className={linkClassName}>
          {link[1]}
        </a>
      );
    }
    return part;
  });
}
