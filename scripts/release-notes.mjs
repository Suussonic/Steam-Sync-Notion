/**
 * Release helpers: the version a tag announces, and the changelog section of that version.
 *
 *   node scripts/release-notes.mjs <tag>   prints the release notes of the tag (e.g. v1.2.0)
 *
 * The command fails when the tag does not match the version in package.json, or when the changelog
 * has no section for it, so a release cannot be published with a wrong number or empty notes.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** "v1.2.0" -> "1.2.0"; null when the tag is not a release tag. */
export function versionOfTag(tag) {
  const match = /^v(\d+\.\d+\.\d+)$/.exec(tag ?? "");
  return match ? match[1] : null;
}

/** Text of the "## [version]" section of a changelog, without its heading; null when absent or empty. */
export function extractReleaseNotes(changelog, version) {
  const lines = changelog.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(`## [${version}]`));
  if (start === -1) return null;

  let end = lines.findIndex((line, i) => i > start && line.startsWith("## "));
  if (end === -1) end = lines.length;

  const notes = lines.slice(start + 1, end).join("\n").trim();
  return notes || null;
}

function main() {
  const tag = process.argv[2];
  const version = versionOfTag(tag);
  if (!version) {
    console.error(`"${tag ?? ""}" is not a release tag (expected vMAJOR.MINOR.PATCH).`);
    process.exit(1);
  }

  const packageVersion = JSON.parse(readFileSync("package.json", "utf8")).version;
  if (packageVersion !== version) {
    console.error(`Tag ${tag} does not match the version in package.json (${packageVersion}).`);
    process.exit(1);
  }

  const notes = extractReleaseNotes(readFileSync("CHANGELOG.md", "utf8"), version);
  if (!notes) {
    console.error(`CHANGELOG.md has no section "## [${version}]" with content.`);
    process.exit(1);
  }
  console.log(notes);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
