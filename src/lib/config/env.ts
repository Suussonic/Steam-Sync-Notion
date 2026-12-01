/** Variables without which the application cannot sign anyone in or call Steam and Notion. */
const REQUIRED_ENV = ["STEAM_API_KEY", "SESSION_SECRET", "NOTION_CLIENT_ID", "NOTION_CLIENT_SECRET", "NOTION_REDIRECT_URI"] as const;

/** iron-session refuses a shorter password. */
const MIN_SESSION_SECRET_LENGTH = 32;

/** Names (never values) of the required variables that are missing or unusable in the given environment. */
export function missingRequiredEnv(env: Record<string, string | undefined> = process.env): string[] {
  return REQUIRED_ENV.filter((name) => {
    const value = env[name]?.trim();
    if (!value) return true;
    return name === "SESSION_SECRET" && value.length < MIN_SESSION_SECRET_LENGTH;
  });
}
