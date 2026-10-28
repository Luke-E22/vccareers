/**
 * Plain-text and Markdown reports for the seed CLIs. The Markdown blocks are meant to be pasted
 * into PROGRESS.md by whoever runs the seed (unpublished sweep rows, open [CONFIRM] items).
 */
import type { SeedData } from "@/lib/data/seed-load";
import { formatIssue } from "@/lib/data/seed-schema";

export function issuesReport(data: Pick<SeedData, "issues">): string {
  const errors = data.issues.filter((i) => i.level === "error");
  const warnings = data.issues.filter((i) => i.level === "warning");
  const lines = [`Validation: ${errors.length} error(s), ${warnings.length} warning(s)`];
  for (const issue of [...errors, ...warnings]) lines.push(`  ${formatIssue(issue)}`);
  return lines.join("\n");
}

/** SPEC 11: rows without name, website or city stay unpublished, with a note in PROGRESS.md. */
export function unpublishedReport(data: Pick<SeedData, "employers" | "rejectedSweepRows">): string {
  const unpublished = data.employers.filter((e) => !e.published);
  const lines = ["### Sweep rows not published", ""];
  if (unpublished.length === 0) lines.push("None: every imported row has a name, a website and a city.");
  for (const e of unpublished) lines.push(`- \`${e.slug}\` (${e.name}, line ${e.line}): missing ${e.missing.join(", ")}`);
  lines.push("", "### Sweep rows rejected (not imported)", "");
  if (data.rejectedSweepRows.length === 0) lines.push("None.");
  for (const r of data.rejectedSweepRows) {
    lines.push(`- line ${r.line}${r.slug ? ` \`${r.slug}\`` : ""}${r.name ? ` (${r.name})` : ""}: ${r.reasons.join("; ")}`);
  }
  return lines.join("\n");
}

/** Every [CONFIRM] in data/, grouped by file. */
export function confirmsReport(data: Pick<SeedData, "confirms">): string {
  const byFile = new Map<string, string[]>();
  for (const c of data.confirms) byFile.set(c.file, [...(byFile.get(c.file) ?? []), c.text]);
  const lines = [`### Open [CONFIRM] items in data/ (${data.confirms.length})`];
  for (const [file, texts] of [...byFile.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    lines.push("", `**${file}**`, "");
    for (const t of texts) lines.push(`- ${t}`);
  }
  return lines.join("\n");
}

export function missingFilesReport(data: Pick<SeedData, "missingFiles">): string {
  return data.missingFiles.length === 0
    ? "Seed files: all present"
    : `Seed files not there yet (their rows are skipped): ${data.missingFiles.join(", ")}`;
}
