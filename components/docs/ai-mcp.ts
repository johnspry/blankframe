// The docs as an MCP server, for AI tools that connect to MCP instead of
// fetching URLs. Read-only: it offers the same material as /api/docs.

import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { buildBrief } from "./ai-brief";
import { guideSections, listSources, readServedSource } from "./ai-sources";

const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};
const MAX_SEARCH_RESULTS = 20;

const text = (value: string) => ({
  content: [{ type: "text" as const, text: value }],
});
const notFound = (value: string) => ({ ...text(value), isError: true });

/** Lines containing every word of the query, across the guide and the source files. */
export function searchDocs(query: string, origin: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const documents = [
    ...guideSections(origin).map((s) => ({
      kind: "guide" as const,
      id: s.id,
      body: s.markdown,
    })),
    ...listSources().map((file) => ({
      kind: "source" as const,
      id: file,
      body: readServedSource(file, origin) ?? "",
    })),
  ];
  const hits: {
    kind: "guide" | "source";
    id: string;
    line: number;
    text: string;
  }[] = [];
  for (const doc of documents) {
    for (const [i, line] of doc.body.split("\n").entries()) {
      const lower = line.toLowerCase();
      if (words.length && words.every((w) => lower.includes(w)))
        hits.push({
          kind: doc.kind,
          id: doc.id,
          line: i + 1,
          text: line.trim().slice(0, 200),
        });
    }
  }
  return { total: hits.length, results: hits.slice(0, MAX_SEARCH_RESULTS) };
}

export function makeDocsServer(origin: string) {
  const server = new McpServer(
    { name: "blankframe-docs", version: "1.0.0" },
    {
      instructions:
        "Docs for BlankFrame, a web app that hosts AI apps. Call get_brief first: it explains how the app works and what an app needs. Then use the other tools for detail.",
    },
  );

  server.registerTool(
    "get_brief",
    {
      description:
        "Start here. How BlankFrame works, the choices to make when building an app for it, what every app needs and the common mistakes.",
      inputSchema: z.object({}),
      annotations: READ_ONLY,
    },
    async () => text(buildBrief(origin)),
  );

  server.registerTool(
    "list_docs",
    {
      description:
        "List the developer guide's sections and the source files that can be read: runnable examples, mock apps and the SDK.",
      inputSchema: z.object({}),
      annotations: READ_ONLY,
    },
    async () =>
      text(
        JSON.stringify(
          {
            guide: guideSections(origin).map(({ id, title }) => ({
              id,
              title,
            })),
            sources: listSources(),
          },
          null,
          2,
        ),
      ),
  );

  server.registerTool(
    "read_guide_section",
    {
      description:
        "Read one section of the developer guide, as Markdown. Get the ids from list_docs.",
      inputSchema: z.object({
        id: z.string().describe("Section id, such as 7-identity-and-tokens"),
      }),
      annotations: READ_ONLY,
    },
    async ({ id }) => {
      const section = guideSections(origin).find((s) => s.id === id);
      return section
        ? text(section.markdown)
        : notFound(`No guide section "${id}". Call list_docs for the ids.`);
    },
  );

  server.registerTool(
    "read_source",
    {
      description:
        "Read one source file. Start from the runnable apps in examples/. Get the paths from list_docs.",
      inputSchema: z.object({
        path: z
          .string()
          .describe("Path, such as examples/hello-agent/server.ts"),
      }),
      annotations: READ_ONLY,
    },
    async ({ path }) => {
      const source = readServedSource(path, origin);
      return source === undefined
        ? notFound(`No source file "${path}". Call list_docs for the paths.`)
        : text(source);
    },
  );

  server.registerTool(
    "search_docs",
    {
      description: `Find lines in the developer guide and source files that contain every word of the query. Returns up to ${MAX_SEARCH_RESULTS} matches; use read_guide_section or read_source to see one in context.`,
      inputSchema: z.object({ query: z.string().min(1).max(200) }),
      annotations: READ_ONLY,
    },
    async ({ query }) =>
      text(JSON.stringify(searchDocs(query, origin), null, 2)),
  );

  return server;
}
