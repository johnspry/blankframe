// Bundles a browser entry file with esbuild, once, so a page can be served
// as a single script. Use your usual build tool in a real app.

import path from "node:path";
import { build } from "esbuild";

const cache = new Map<string, Promise<string>>();

export function bundle(file: string): Promise<string> {
  let p = cache.get(file);
  if (!p) {
    p = build({
      entryPoints: [path.resolve(file)],
      bundle: true,
      format: "esm",
      target: "es2022",
      minify: true,
      write: false,
      logLevel: "silent",
    }).then((r) => r.outputFiles[0].text);
    cache.set(file, p);
  }
  return p;
}
