// Notes — browser-hosted, Level 1, a plain MCP server (spec §18). The user's
// model drives it; `list_notes` returns a standard MCP Apps widget. Nothing
// here is BlankFrame specific except the optional server-card extension.

import { McpServer } from "@modelcontextprotocol/server";
import {
  RESOURCE_MIME_TYPE,
  registerAppResource,
  registerAppTool,
} from "@modelcontextprotocol/ext-apps/server";
import { z } from "zod";
import { BF_EXT, bundle, json, preflight, serve, originFor } from "./common";
import { mcpEndpoint } from "./mcp-http";

export const NOTES_PORT = 4003;
const ORIGIN = originFor(NOTES_PORT);
const LIST_URI = "ui://notes/list";

/** Each connection (one visitor's page) gets its own notes, so visitors never see each other's. */
function seedNotes(): { text: string; at: string }[] {
  return [
    "Buy coffee beans",
    "Ask Priya for the Lisbon restaurant list",
    "Renew the car insurance before the 20th",
    "Gift idea for Sam: the blue ceramic mugs",
  ].map((text) => ({ text, at: new Date(0).toISOString() }));
}

const serverCard = {
  name: "dev.example/notes",
  title: "Notes",
  description: "A tiny notes app.",
  version: "0.1.0",
  remotes: [{ type: "streamable-http", url: `${ORIGIN}/mcp` }],
  skills: [
    { id: "notes", name: "Notes", description: "Keep notes", tags: ["notes"] },
  ],
  _meta: {
    [BF_EXT]: {
      level: 1,
      ui: {
        openingTool: "list_notes",
        page: {
          background: "#fdf3d7",
          foreground: "#3b2a05",
          muted: "#6b5310",
          border: "#e7cf8e",
        },
        input: {
          width: 600,
          placeholder: "Jot something down",
          suggestions: ["show my notes", "note: call the bank on Friday"],
          theme: {
            background: "#ffffff",
            foreground: "#3b2a05",
            border: "#b45309",
            accent: "#b45309",
            accentForeground: "#ffffff",
            radius: 16,
          },
        },
      },
      scopes: { install: [], runtime: [] },
    },
  },
};

function widgetHtml(script: string) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box}body{font-family:system-ui,sans-serif;margin:0;padding:14px;background:#fdf3d7;color:#3b2a05}
h2{margin:0 0 12px;font-size:15px;font-weight:600}
ul{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}
h2{font-size:22px;font-weight:700}
li{min-height:130px;padding:14px;border-radius:4px;font-size:15px;line-height:1.35;background:#fff59d;overflow-wrap:anywhere;box-shadow:0 2px 6px #3b2a0526;transform:rotate(-.6deg)}
li:nth-child(4n+2){background:#b3e5fc;transform:rotate(.7deg)}li:nth-child(4n+3){background:#c8e6c9;transform:rotate(-.3deg)}li:nth-child(4n){background:#f8bbd0;transform:rotate(.5deg)}
</style></head><body><h2 id="count">Notes</h2><ul id="list"><li>Loading…</li></ul>
<script type="module">${script}</script></body></html>`;
}

function makeServer(widget: string) {
  const notes = seedNotes();
  const server = new McpServer({ name: "notes", version: "0.1.0" });
  registerAppResource(
    server,
    "Notes list",
    LIST_URI,
    { description: "Shows your notes" },
    async () => ({
      contents: [
        {
          uri: LIST_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: widgetHtml(widget),
        },
      ],
    }),
  );
  registerAppTool(
    server,
    "list_notes",
    {
      description: "List all notes",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true },
      _meta: { ui: { resourceUri: LIST_URI } },
    },
    async () => ({
      content: [
        {
          type: "text",
          text: `${notes.length} note${notes.length === 1 ? "" : "s"}: ${notes.map((n) => n.text).join("; ")}`,
        },
      ],
      structuredContent: { notes },
    }),
  );
  server.registerTool(
    "add_note",
    { description: "Add a note", inputSchema: z.object({ text: z.string() }) },
    async ({ text }) => {
      notes.push({ text, at: new Date().toISOString() });
      return { content: [{ type: "text", text: `Added note: ${text}` }] };
    },
  );
  return server;
}

export async function startNotes() {
  const widget = await bundle("mocks/ui/notes-widget.ts");
  const mcp = mcpEndpoint(() => makeServer(widget));
  return serve(NOTES_PORT, async (req) => {
    const url = new URL(req.url);
    const pre = preflight(req, url.pathname.startsWith("/.well-known"));
    if (pre) return pre;
    if (url.pathname === "/.well-known/mcp/server-card.json")
      return json(req, serverCard, 200, true);
    if (url.pathname === "/mcp") return mcp(req);
    return json(req, { error: "not found" }, 404);
  });
}
