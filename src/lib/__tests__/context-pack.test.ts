import { describe, expect, it } from "vitest";
import { buildContextPack } from "../context-pack";
import type { NoteRecord, SearchIndex } from "../types";

describe("buildContextPack", () => {
  it("formats active note, working rules, connected notes, and brain map", () => {
    const focusNote: NoteRecord = {
      path: "projects/second-brain.md",
      sha: "abc123",
      content: "---\nid: second-brain\n---\n\n# Second Brain\n\nBody details.",
      frontmatter: {
        id: "second-brain",
        title: "Second Brain",
        type: "project",
        status: "active",
        stack: ["Next.js", "Markdown"],
        tags: ["ai-memory"],
      },
      body: "# Second Brain\n\nBody details.",
      wikilinks: ["working-rules"],
    };

    const searchIndex: SearchIndex = {
      version: 1,
      notes: [
        {
          id: "working-rules",
          path: "core/working-rules.md",
          domain: "core",
          title: "Working Rules",
          type: "core",
          stack: [],
          tags: ["workflow"],
          excerpt: "Plan and confirm before implementing.",
          headings: [],
          links: [],
          backlinks: ["second-brain"],
        },
        {
          id: "second-brain",
          path: "projects/second-brain.md",
          domain: "projects",
          title: "Second Brain",
          type: "project",
          status: "active",
          stack: ["Next.js", "Markdown"],
          tags: ["ai-memory"],
          excerpt: "Dual-purpose shared brain.",
          headings: [],
          links: ["working-rules"],
          backlinks: [],
        },
      ],
    };

    const pack = buildContextPack({
      focusNote,
      searchIndex,
      workingRulesExcerpt: "Plan first, then confirm.",
    });

    expect(pack).toContain("# Context Pack: Second Brain");
    expect(pack).toContain("## Core Working Rules (Summary)");
    expect(pack).toContain("## Connected Notes");
    expect(pack).toContain("core/working-rules.md");
    expect(pack).toContain("## Brain Map (IDs & Paths)");
  });
});
