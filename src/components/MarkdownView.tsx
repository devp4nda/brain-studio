"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { SearchNote } from "@/lib/types";

interface MarkdownViewProps {
  markdown: string;
  notes: SearchNote[];
}

function encodeNoteHref(notePath: string): string {
  return `/notes/${notePath.split("/").map(encodeURIComponent).join("/")}`;
}

function isSafeExternalUrl(href: string): boolean {
  try {
    const parsed = new URL(href);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return href.startsWith("/");
  }
}

function renderInline(
  text: string,
  noteMap: Map<string, SearchNote>,
  keyPrefix: string
): ReactNode[] {
  const tokenRegex =
    /(\[\[([^[\]]+)\]\]|\[([^\]]+)\]\(([^)]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*)/g;
  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let seq = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }

    const key = `${keyPrefix}-${seq++}`;
    if (match[2] !== undefined) {
      const [rawTarget, rawAlias] = match[2].split("|");
      const targetKey = rawTarget.split("#")[0].trim().toLowerCase();
      const targetNote = noteMap.get(targetKey);
      const label = (rawAlias || rawTarget).trim();
      if (targetNote) {
        parts.push(
          <Link
            key={key}
            href={encodeNoteHref(targetNote.path)}
            className="inline-flex items-center rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[0.9em] font-medium text-[var(--accent)] underline decoration-[var(--border)] underline-offset-2 hover:decoration-[var(--accent)]"
          >
            {label}
          </Link>
        );
      } else {
        parts.push(
          <span
            key={key}
            title="Note does not exist yet"
            className="inline-flex items-center rounded border border-dashed border-[var(--border)] px-1.5 py-0.5 text-[0.9em] text-[var(--muted)]"
          >
            [[{label}]]
          </span>
        );
      }
    } else if (match[3] !== undefined && match[4] !== undefined) {
      const label = match[3];
      const href = match[4].trim();
      if (isSafeExternalUrl(href)) {
        parts.push(
          <a
            key={key}
            href={href}
            target={href.startsWith("/") ? undefined : "_blank"}
            rel={href.startsWith("/") ? undefined : "noopener noreferrer"}
            className="text-[var(--accent)] underline underline-offset-2"
          >
            {label}
          </a>
        );
      } else {
        parts.push(label);
      }
    } else if (match[5] !== undefined) {
      parts.push(
        <code
          key={key}
          className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[0.88em] text-[var(--fg)]"
        >
          {match[5]}
        </code>
      );
    } else if (match[6] !== undefined) {
      parts.push(<strong key={key}>{match[6]}</strong>);
    } else if (match[7] !== undefined) {
      parts.push(<em key={key}>{match[7]}</em>);
    }

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

export function MarkdownView({ markdown, notes }: MarkdownViewProps) {
  const noteMap = new Map<string, SearchNote>();
  for (const note of notes) {
    noteMap.set(note.id.toLowerCase(), note);
    noteMap.set(note.path.replace(/\.md$/i, "").toLowerCase(), note);
    const stem = note.path.split("/").pop()?.replace(/\.md$/i, "").toLowerCase();
    if (stem) noteMap.set(stem, note);
  }

  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(
        <pre
          key={`code-${i}`}
          className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5 font-mono text-xs leading-relaxed text-[var(--fg)]"
        >
          {lang && (
            <div className="mb-1.5 text-[11px] uppercase tracking-wide text-[var(--muted)]">
              {lang}
            </div>
          )}
          <code>{codeLines.join("\n")}</code>
        </pre>
      );
      continue;
    }

    // Headings
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = renderInline(headingMatch[2], noteMap, `h-${i}`);
      if (level === 1) {
        blocks.push(
          <h1 key={`h-${i}`} className="text-2xl font-bold tracking-tight text-[var(--fg)]">
            {content}
          </h1>
        );
      } else if (level === 2) {
        blocks.push(
          <h2
            key={`h-${i}`}
            className="mt-5 border-b border-[var(--border)] pb-1.5 text-lg font-semibold text-[var(--fg)]"
          >
            {content}
          </h2>
        );
      } else {
        blocks.push(
          <h3 key={`h-${i}`} className="mt-4 text-base font-semibold text-[var(--fg)]">
            {content}
          </h3>
        );
      }
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      blocks.push(<hr key={`hr-${i}`} className="border-[var(--border)]" />);
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={`bq-${i}`}
          className="border-l-2 border-[var(--accent)] pl-3.5 text-sm italic text-[var(--muted)]"
        >
          {renderInline(quoteLines.join(" "), noteMap, `bq-${i}`)}
        </blockquote>
      );
      continue;
    }

    // Table
    if (trimmed.startsWith("|") && i + 1 < lines.length && lines[i + 1].trim().startsWith("|")) {
      const parseRow = (row: string) =>
        row
          .trim()
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((c) => c.trim());

      const headers = parseRow(lines[i]);
      i += 2; // Skip header + separator
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        rows.push(parseRow(lines[i]));
        i += 1;
      }
      blocks.push(
        <div key={`tbl-${i}`} className="overflow-x-auto rounded-lg border border-[var(--border)]">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-[var(--surface-subtle)]">
              <tr>
                {headers.map((h, idx) => (
                  <th key={idx} className="border-b border-[var(--border)] px-3 py-2 font-semibold">
                    {renderInline(h, noteMap, `th-${i}-${idx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="border-b border-[var(--border)] last:border-b-0">
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="px-3 py-2 text-[var(--fg)]">
                      {renderInline(cell, noteMap, `td-${i}-${rIdx}-${cIdx}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Unordered or Ordered List
    if (/^[-*+]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
      const ordered = /^\d+\.\s+/.test(trimmed);
      const items: string[] = [];
      while (
        i < lines.length &&
        (ordered
          ? /^\d+\.\s+/.test(lines[i].trim())
          : /^[-*+]\s+/.test(lines[i].trim()))
      ) {
        items.push(lines[i].trim().replace(/^([-*+]|\d+\.)\s+/, ""));
        i += 1;
      }
      const ListTag = ordered ? "ol" : "ul";
      blocks.push(
        <ListTag
          key={`list-${i}`}
          className={`space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--fg)] ${
            ordered ? "list-decimal" : "list-disc"
          }`}
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, noteMap, `li-${i}-${idx}`)}</li>
          ))}
        </ListTag>
      );
      continue;
    }

    // Paragraph
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith("#") &&
      !lines[i].trim().startsWith("```") &&
      !lines[i].trim().startsWith(">") &&
      !/^[-*+]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push(
      <p key={`p-${i}`} className="text-sm leading-relaxed text-[var(--fg)]">
        {renderInline(paraLines.join(" "), noteMap, `p-${i}`)}
      </p>
    );
  }

  return <div className="space-y-3">{blocks}</div>;
}
