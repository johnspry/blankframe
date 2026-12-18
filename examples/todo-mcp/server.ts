// Todo: a plain MCP server, used by the person's own model. Level 1, with an
// MCP Apps widget that shows the list. Nothing here is BlankFrame specific
// except the optional `_meta` in the server card.
//
//   npx tsx examples/todo-mcp/server.ts
//   then add localhost:5103 and send: /add_todo {"text": "Buy milk"}

import path from "node:path";
import { McpServer } from "@modelcontextprotocol/server";
import {
  RESOURCE_MIME_TYPE,
  registerAppResource,
  registerAppTool,
} from "@modelcontextprotocol/ext-apps/server";
import { z } from "zod";
import { bundle } from "../_lib/bundle";
import { aboutPage, json, preflight, serve } from "../_lib/http";
import { mcpHandler } from "../_lib/mcp";

const PORT = 5103;
const ORIGIN = `http://localhost:${PORT}`;

// #region card
const serverCard = {
  name: "dev.example/todo",
  title: "Todo",
  description: "A to-do list your own model can use.",
  version: "1.0.0",
  remotes: [{ type: "streamable-http", url: `${ORIGIN}/mcp` }],
  skills: [
    {
      id: "todo",
      name: "To-dos",
      description: "Adds and lists to-dos",
      tags: ["todo", "tasks"],
    },
  ],
  _meta: { "https://blankframe.dev/ext/app/v0": { level: 1 } },
};
// #endregion card

const todos: { text: string; done: boolean }[] = [];

// #region widget
const LIST_URI = "ui://todo/list";

function widgetHtml(script: string) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    body { font-family: system-ui; margin: 0; padding: 12px 16px; }
    h2 { font-size: 15px; margin: 0 0 8px; } ul { margin: 0; padding-left: 20px; }
  </style></head><body><h2>To-dos</h2><ul id="list"></ul>
  <script type="module">${script}</script></body></html>`;
}
// #endregion widget

function makeServer(widgetScript: string) {
  const server = new McpServer({ name: "todo", version: "1.0.0" });

  // #region tools
  server.registerTool(
    "add_todo",
    { description: "Add a to-do", inputSchema: z.object({ text: z.string() }) },
    async ({ text }) => {
      todos.push({ text, done: false });
      return { content: [{ type: "text", text: `Added “${text}”.` }] };
    },
  );

  // A tool linked to a UI resource: BlankFrame shows the widget with its result.
  registerAppTool(
    server,
    "list_todos",
    {
      description: "Show the to-do list",
      inputSchema: z.object({}),
      _meta: { ui: { resourceUri: LIST_URI } },
    },
    async () => ({
      content: [{ type: "text", text: `${todos.length} to-do(s).` }],
      structuredContent: { todos },
    }),
  );

  registerAppResource(
    server,
    "To-do list",
    LIST_URI,
    { description: "The list" },
    async () => ({
      contents: [
        {
          uri: LIST_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: widgetHtml(widgetScript),
        },
      ],
    }),
  );
  // #endregion tools

  return server;
}

const widgetScript = await bundle(path.join(import.meta.dirname, "widget.ts"));
const mcp = mcpHandler(() => makeServer(widgetScript));

serve(PORT, async (req) => {
  const url = new URL(req.url);
  const pre = preflight(req);
  if (pre) return pre;
  if (url.pathname === "/.well-known/mcp/server-card.json")
    return json(req, serverCard, { isPublic: true });
  if (url.pathname === "/mcp") return mcp(req);
  if (url.pathname === "/") return aboutPage(serverCard.title, PORT, "mcp");
  return json(req, { error: "not found" }, { status: 404 });
});
