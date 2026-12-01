import { timingSafeEqual } from "crypto";

/** Shortest accepted secret: the cron route can start a synchronisation for every opted-in account. */
export const CRON_SECRET_MIN_LENGTH = 16;

/** True when the cron secret is set and long enough. */
export function isCronConfigured(secret: string | undefined = process.env.CRON_SECRET): boolean {
  return !!secret && secret.length >= CRON_SECRET_MIN_LENGTH;
}

/**
 * Checks an `Authorization: Bearer <secret>` header against the cron secret, in constant time.
 * The scheduler (system cron, Docker scheduler profile...) sends this header with the CRON_SECRET value.
 */
export function isCronAuthorized(
  authorization: string | null,
  secret: string | undefined = process.env.CRON_SECRET
): boolean {
  if (!isCronConfigured(secret) || !authorization) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(authorization);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
