import { describe, expect, it } from "vitest";
import { slugifyNoteId, validateVaultPath } from "../vault-path";

describe("validateVaultPath", () => {
  it("accepts valid domain markdown paths", () => {
    expect(validateVaultPath("projects/second-brain.md")).toEqual({
      ok: true,
      path: "projects/second-brain.md",
      domain: "projects",
    });
    expect(validateVaultPath("ideas/context-packs.md")).toEqual({
      ok: true,
      path: "ideas/context-packs.md",
      domain: "ideas",
    });
  });

  it("rejects traversal, templates, non-markdown, and outside paths", () => {
    expect(validateVaultPath("../secret.md").ok).toBe(false);
    expect(validateVaultPath("projects/../../etc.md").ok).toBe(false);
    expect(validateVaultPath("projects/_template.md").ok).toBe(false);
    expect(validateVaultPath("scripts/build-index.mjs").ok).toBe(false);
    expect(validateVaultPath("projects\\ciel.md").ok).toBe(false);
    expect(validateVaultPath("/core/profile.md").ok).toBe(false);
  });

  it("slugifies note IDs cleanly", () => {
    expect(slugifyNoteId("  My New Idea! (V2) ")).toBe("my-new-idea-v2");
  });
});
