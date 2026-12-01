import { describe, expect, it } from "vitest";
import { extractReleaseNotes, versionOfTag } from "../scripts/release-notes.mjs";

const CHANGELOG = `# Journal des modifications

## [1.1.0] - 2026-12-01

### Ajouté

- Tags.

## [1.0.1] - 2026-12-01

- Correctifs.

## [1.0.0] - 2026-11-29

Première version stable.
`;

describe("versionOfTag", () => {
  it("reads vMAJOR.MINOR.PATCH tags only", () => {
    expect(versionOfTag("v1.2.0")).toBe("1.2.0");
    expect(versionOfTag("1.2.0")).toBeNull();
    expect(versionOfTag("v1.2")).toBeNull();
    expect(versionOfTag("v1.2.0-beta")).toBeNull();
    expect(versionOfTag(undefined)).toBeNull();
  });
});

describe("extractReleaseNotes", () => {
  it("returns the section of the version, up to the next one", () => {
    expect(extractReleaseNotes(CHANGELOG, "1.1.0")).toBe("### Ajouté\n\n- Tags.");
    expect(extractReleaseNotes(CHANGELOG, "1.0.1")).toBe("- Correctifs.");
  });

  it("returns the last section up to the end of the file", () => {
    expect(extractReleaseNotes(CHANGELOG, "1.0.0")).toBe("Première version stable.");
  });

  it("returns null for a missing or empty section", () => {
    expect(extractReleaseNotes(CHANGELOG, "9.9.9")).toBeNull();
    expect(extractReleaseNotes("## [2.0.0] - 2027-01-01\n\n## [1.0.0] - 2026-01-01\n- x", "2.0.0")).toBeNull();
  });
});
