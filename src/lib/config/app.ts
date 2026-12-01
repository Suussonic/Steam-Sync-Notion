/**
 * Product identity shared by outbound requests, the interface and the legal pages.
 * The NEXT_PUBLIC_* variables are optional deployment details (see .env.example).
 */

import pkg from "../../../package.json";

export const APP_NAME = "Steam Sync Notion";
/** Single source of truth: the version of package.json (only used by server code). */
export const APP_VERSION: string = pkg.version;

/** Public base URL of this deployment (OpenID realm and return URL). */
export const APP_URL = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");

/** Operator of this deployment, named in the privacy policy and the terms (empty: the pages use a generic wording). */
export const OPERATOR_NAME = process.env.NEXT_PUBLIC_OPERATOR_NAME?.trim() || "";
/** Contact address for privacy requests, also sent in the User-Agent of outbound requests. */
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() || "";
/** Country or region where the data of this deployment is hosted. */
export const DATA_REGION = process.env.NEXT_PUBLIC_DATA_REGION?.trim() || "";

/** Honest identification of the application towards Steam and Notion. */
export const USER_AGENT = `SteamSyncNotion/${APP_VERSION}${CONTACT_EMAIL ? ` (contact: ${CONTACT_EMAIL})` : ""}`;
