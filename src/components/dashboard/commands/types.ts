export interface CommandInfo {
  name: string;
  group: "image" | "game" | "user" | "meta";
  description: string;
  example: string;
}

/** Shape of the JSON answer of /api/steam. */
export interface ApiResult {
  ok: boolean;
  command: string;
  kind: "image" | "text" | "help" | "error";
  title: string;
  imageUrl?: string;
  imageUrls?: string[];
  url?: string;
  text?: string;
  fields?: Array<{ label: string; value: string }>;
  items?: Array<{ name: string; imageUrl?: string; description?: string; details?: string[]; group?: string }>;
  layout?: "gallery" | "list";
  error?: string;
}

/** Asks the console to run a command line; `id` makes two identical requests distinct. */
export interface RunRequest {
  line: string;
  id: number;
}

/** Display order of the command groups; their title is the `commands.group.<group>` message. */
export const GROUP_ORDER: ReadonlyArray<CommandInfo["group"]> = ["image", "game", "user", "meta"];

/** Removes a leading "/steam" so a command can be pasted as typed in Notion. */
export const stripPrefix = (input: string) => input.replace(/^\s*[/!]?steam\s+/i, "").trim();
