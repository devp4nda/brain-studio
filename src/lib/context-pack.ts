import type { NoteRecord, SearchIndex, SearchNote } from "./types";

export function buildContextPack(params: {
  focusNote: NoteRecord;
  searchIndex: SearchIndex | null;
  workingRulesExcerpt?: string;
}): string {
  const { focusNote, searchIndex, workingRulesExcerpt } = params;
  const fm = focusNote.frontmatter;
  const allNotes = searchIndex?.notes ?? [];
  const noteMap = new Map<string, SearchNote>(allNotes.map((n) => [n.id, n]));

  const lines: string[] = [
    `# Context Pack: ${fm.title}`,
    "",
    `Source: \`${focusNote.path}\` (${fm.type}${fm.status ? ` · status: ${fm.status}` : ""}${fm.stage ? ` · stage: ${fm.stage}` : ""})`,
    fm.stack.length > 0 ? `Stack: ${fm.stack.join(", ")}` : "",
    fm.tags.length > 0 ? `Tags: ${fm.tags.join(", ")}` : "",
    "",
  ].filter((line, idx) => line !== "" || idx === 1 || idx === 5);

  if (workingRulesExcerpt) {
    lines.push("## Core Working Rules (Summary)", "", workingRulesExcerpt, "");
  }

  lines.push("## Active Note", "", focusNote.body.trim(), "");

  const linkedIds = Array.from(
    new Set([
      ...focusNote.wikilinks,
      ...(noteMap.get(fm.id)?.backlinks ?? []),
    ])
  ).slice(0, 6);

  if (linkedIds.length > 0) {
    lines.push("## Connected Notes", "");
    for (const id of linkedIds) {
      const target = noteMap.get(id);
      if (target) {
        lines.push(`- **${target.title}** (\`${target.path}\`): ${target.excerpt}`);
      }
    }
    lines.push("");
  }

  if (allNotes.length > 0) {
    lines.push("## Brain Map (IDs & Paths)", "");
    for (const item of allNotes) {
      const state = item.status ?? item.stage ?? item.type;
      lines.push(`- \`${item.id}\` (${state}) -> \`${item.path}\``);
    }
    lines.push("");
  }

  return `${lines.join("\n").trim()}\n`;
}
