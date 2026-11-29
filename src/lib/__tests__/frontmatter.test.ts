import { describe, expect, it } from "vitest";
import {
  extractWikilinks,
  parseNoteMarkdown,
  updateNoteFrontmatter,
} from "../frontmatter";

const SAMPLE = `---
id: sample-app
title: Sample App
type: project
status: idea
stack:
  - Next.js
  - TypeScript
tags:
  - web
  - local-first
updated: 2026-11-29
---

# Sample App

Uses [[working-rules]] and [[portable-context-packs|Context Packs]].

\`\`\`md
Ignore [[code-block-link]] inside code fences.
\`\`\`
`;

describe("frontmatter & wikilinks", () => {
  it("parses frontmatter fields and excludes fenced code links", () => {
    const parsed = parseNoteMarkdown(SAMPLE, "projects/sample-app.md");
    expect(parsed.frontmatter.id).toBe("sample-app");
    expect(parsed.frontmatter.status).toBe("idea");
    expect(parsed.frontmatter.stack).toEqual(["Next.js", "TypeScript"]);
    expect(parsed.frontmatter.tags).toEqual(["web", "local-first"]);
    expect(parsed.wikilinks).toEqual(["working-rules", "portable-context-packs"]);
  });

  it("updates status and date while preserving body text", () => {
    const next = updateNoteFrontmatter(SAMPLE, "projects/sample-app.md", {
      status: "prototype",
      updated: "2026-11-30",
    });
    const reparsed = parseNoteMarkdown(next, "projects/sample-app.md");
    expect(reparsed.frontmatter.status).toBe("prototype");
    expect(reparsed.frontmatter.updated).toBe("2026-11-30");
    expect(reparsed.frontmatter.stack).toEqual(["Next.js", "TypeScript"]);
    expect(reparsed.body).toContain("Uses [[working-rules]]");
  });

  it("deduplicates wikilink aliases and anchors", () => {
    const links = extractWikilinks("See [[ciel#status|Ciel]] and [[ciel]].");
    expect(links).toEqual(["ciel"]);
  });
});
