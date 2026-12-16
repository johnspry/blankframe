// Reads code from the runnable examples, so the docs always show the exact
// code the end-to-end tests run. `// #region name` / `// #endregion name`
// mark the parts a guide shows; the markers themselves are never shown.

import { readFileSync } from "node:fs";
import path from "node:path";

const MARKER = /^\s*\/\/ #(end)?region\b.*$/;

export function readSource(file: string, region?: string): string {
  const text = readFileSync(
    path.join(/* turbopackIgnore: true */ process.cwd(), file),
    "utf8",
  ); // read at build time; the pages are static
  let lines = text.split("\n");
  if (region) {
    const start = lines.findIndex((l) => l.trim() === `// #region ${region}`);
    const end = lines.findIndex(
      (l, i) => i > start && l.trim() === `// #endregion ${region}`,
    );
    if (start < 0 || end < 0)
      throw new Error(`No region "${region}" in ${file}`);
    lines = lines.slice(start + 1, end);
  }
  lines = lines.filter((l) => !MARKER.test(l));
  while (lines.length && !lines[0].trim()) lines.shift();
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const indent = Math.min(
    ...lines.filter((l) => l.trim()).map((l) => l.match(/^ */)![0].length),
  );
  return lines.map((l) => l.slice(indent)).join("\n");
}
