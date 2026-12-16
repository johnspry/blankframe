// What the AI endpoints serve: the developer guide, split by section, and the
// source files people are told to copy from. Only files found under SOURCE_ROOTS
// can be served, and paths are matched against that list, never joined to a
// request.

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const SOURCE_ROOTS = [
  "docs",
  "examples",
  "mocks",
  "packages/sdk",
  "packages/blocks",
];
const SERVED_FILE = /\.(ts|md)$/;
const GUIDE = "docs/developer-guide.md";

function read(file: string): string {
  return readFileSync(
    path.join(/* turbopackIgnore: true */ process.cwd(), file),
    "utf8",
  );
}

export function listSources(): string[] {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(
      path.join(/* turbopackIgnore: true */ process.cwd(), dir),
      { withFileTypes: true },
    )) {
      if (entry.name === "node_modules") continue;
      const child = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(child);
      else if (SERVED_FILE.test(entry.name)) files.push(child);
    }
  };
  SOURCE_ROOTS.forEach(walk);
  return files.sort();
}

/** The file's text, or undefined if it isn't on the list. */
export function readServedSource(
  file: string,
  origin: string,
): string | undefined {
  const sources = listSources();
  if (!sources.includes(file)) return undefined;
  return file.endsWith(".md")
    ? absoluteLinks(read(file), file, origin, sources)
    : read(file);
}

/** GitHub-style heading anchor, matching the links in the guide's contents. */
function slug(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/[`'’.,:()]/g, "")
    .trim()
    .replace(/\s+/g, "-");
}

/** Relative links point at files; make them work for a reader with only a URL. */
function absoluteLinks(
  markdown: string,
  from: string,
  origin: string,
  sources: string[],
): string {
  return markdown.replace(
    /\]\((?!https?:|#)([^)#]+)(#[^)]*)?\)/g,
    (_all, target: string) => {
      const file = path.posix.join(path.posix.dirname(from), target);
      return sources.includes(file)
        ? `](${origin}/api/docs/source/${file})`
        : `](${origin}/api/docs)`;
    },
  );
}

export interface GuideSection {
  id: string;
  title: string;
  markdown: string;
}

/** The developer guide, split at its numbered sections. Links work from any one section. */
export function guideSections(origin: string): GuideSection[] {
  const text = absoluteLinks(read(GUIDE), GUIDE, origin, listSources());
  const sections: GuideSection[] = [];
  const owner = new Map<string, string>();
  let current: GuideSection | undefined;
  let inFence = false;
  for (const line of text.split("\n")) {
    if (line.startsWith("```")) inFence = !inFence;
    const h2 = !inFence && line.match(/^## (.+)$/);
    const h3 = !inFence && line.match(/^### (.+)$/);
    if (h2) {
      current = { id: slug(h2[1]), title: h2[1], markdown: "" };
      sections.push(current);
      owner.set(current.id, current.id);
    } else if (h3 && current) {
      owner.set(slug(h3[1]), current.id);
    }
    if (current) current.markdown += `${line}\n`;
  }
  return sections.map((s) => ({
    ...s,
    markdown: s.markdown
      .replace(/\n---\s*$/, "\n")
      .trim()
      .replace(/\]\(#([^)]+)\)/g, (all, anchor: string) => {
        const id = owner.get(anchor);
        return id ? `](${origin}/api/docs/guide/${id})` : all;
      }),
  }));
}

/** Everything in one file, for an AI that can only take pasted text. */
export function buildFullReference(brief: string, origin: string): string {
  const guide = guideSections(origin).map((s) => s.markdown);
  const examples = listSources().filter((f) => f.startsWith("examples/"));
  const sdk = listSources().filter((f) => f.startsWith("packages/sdk/"));
  const fenced = (file: string) =>
    `### ${file}\n\n\`\`\`${file.endsWith(".md") ? "markdown" : "ts"}\n${readServedSource(file, origin)}\n\`\`\``;
  return (
    [
      brief.trim(),
      "---\n\n# Developer guide",
      ...guide,
      "---\n\n# Standards versions",
      readServedSource("docs/standards-versions.md", origin)!.trim(),
      "---\n\n# Runnable examples",
      ...examples.map(fenced),
      "---\n\n# @blankframe/sdk",
      ...sdk.map(fenced),
    ].join("\n\n") + "\n"
  );
}

export const AI_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "X-Content-Type-Options": "nosniff",
} as const;

export function textResponse(
  body: string,
  contentType = "text/markdown",
): Response {
  return new Response(body, {
    headers: { "Content-Type": `${contentType}; charset=utf-8`, ...AI_HEADERS },
  });
}
