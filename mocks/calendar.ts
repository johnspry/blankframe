// Calendar — browser-hosted, Level 2, MCP (spec §18). The whole surface is a
// persistent MCP Apps entry view; the user's model drives the tools; it can
// receive handoffs (e.g. a trip itinerary) from other apps.

import { McpServer } from "@modelcontextprotocol/server";
import {
  RESOURCE_MIME_TYPE,
  registerAppResource,
  registerAppTool,
} from "@modelcontextprotocol/ext-apps/server";
import { z } from "zod";
import { BF_EXT, bundle, json, preflight, serve, originFor } from "./common";
import { mcpEndpoint } from "./mcp-http";

export const CALENDAR_PORT = 4006;
const ORIGIN = originFor(CALENDAR_PORT);
const MAIN_URI = "ui://calendar/main";

export interface CalEvent {
  title: string;
  start: string;
  end: string;
}

/** Some believable plans around today, so the month isn't empty on first look. */
function inDays(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
/** Sending the same plan twice doesn't double it up. */
function addOnce(events: CalEvent[], e: CalEvent) {
  const same = (x: CalEvent) =>
    x.title === e.title && x.start === e.start && x.end === e.end;
  if (!events.some(same)) events.push(e);
}

/** Each connection (one visitor's page) gets its own calendar, so visitors never see each other's events. */
function seedEvents(): CalEvent[] {
  return [
    { title: "Design review", start: inDays(1), end: inDays(1) },
    { title: "Lunch with Priya", start: inDays(3), end: inDays(3) },
    { title: "Team offsite", start: inDays(8), end: inDays(9) },
  ];
}

const serverCard = {
  name: "dev.example/calendar",
  title: "Calendar",
  description: "Your calendar, with a model to talk to it.",
  version: "0.1.0",
  remotes: [{ type: "streamable-http", url: `${ORIGIN}/mcp` }],
  skills: [
    {
      id: "calendar",
      name: "Calendar",
      description: "Adds and lists events",
      tags: ["calendar", "schedule"],
    },
  ],
  _meta: {
    [BF_EXT]: {
      level: 2,
      ui: { entry: MAIN_URI },
      scopes: { install: ["handoff.receive"], runtime: [] },
    },
  },
};

const eventSchema = z.object({
  title: z.string(),
  start: z.string(),
  end: z.string(),
});

function mainHtml(script: string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Calendar</title><style>
*{box-sizing:border-box}
:root{--ink:#14213d;--muted:#55607a;--line:#dfe3ec;--accent:#2563eb;--tint:#eaf0ff}
html,body{height:100%}
body{margin:0;font-family:system-ui,sans-serif;color:var(--ink);background:#fff;display:grid;grid-template-columns:minmax(0,1fr) 352px}
.month{display:grid;grid-template-rows:auto auto minmax(0,1fr);min-height:0;height:100vh}
header{display:flex;align-items:center;gap:6px;padding:14px 16px 14px 72px}
h1{margin:0 10px 0 0;font-size:22px;font-weight:600}
button{font:inherit;color:inherit;background:none;border:1px solid var(--line);border-radius:8px;min-width:36px;height:36px;padding:0 10px;cursor:pointer}
button:hover{background:#f3f5fa}
.dow,.grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr))}
.dow{border-bottom:1px solid var(--line);font-size:13px;font-weight:600;color:var(--muted)}.dow span{padding:6px 8px}
.grid{grid-auto-rows:minmax(0,1fr);min-height:0}
.day{border-right:1px solid var(--line);border-bottom:1px solid var(--line);padding:6px;overflow:hidden;min-width:0}
.day:nth-child(7n){border-right:0}.day.out{background:#f7f8fb}.day.out .n{color:#6b7488}
.n{display:inline-grid;place-items:center;min-width:24px;height:24px;font-size:13px;border-radius:50%}
.today .n{background:var(--accent);color:#fff;font-weight:600}
.chip{display:block;margin-top:3px;padding:2px 6px;border-radius:5px;background:var(--tint);color:#1a3fa8;font-size:12px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
aside{border-left:1px solid var(--line);display:grid;grid-template-rows:auto minmax(0,1fr);height:100vh;min-height:0}
.agenda{padding:18px 16px 12px;border-bottom:1px solid var(--line);max-height:42vh;overflow:auto}
h2{margin:0 0 10px;font-size:14px;font-weight:600}
#events{margin:0;padding:0;list-style:none;display:grid;gap:10px}
#events li{font-size:14px;font-weight:500}#events time{display:block;font-size:12px;font-weight:400;color:var(--muted)}
bf-transcript{overflow:auto;padding:12px 16px 220px;font-size:14px}
bf-composer{padding:12px}
@media(max-width:820px){body{grid-template-columns:1fr;height:auto}aside{border-left:0;height:auto}.month{height:80vh}}
</style></head><body>
<section class="month" aria-label="Month">
<header><h1 id="title" aria-live="polite"></h1><button id="prev" aria-label="Previous month">‹</button><button id="next" aria-label="Next month">›</button><button id="today">Today</button></header>
<div class="dow" aria-hidden="true"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span></div>
<div class="grid" id="grid"></div>
</section>
<aside><div class="agenda"><h2>Events</h2><ul id="events" aria-label="Events"><li>No events yet.</li></ul></div>
<bf-transcript></bf-transcript><bf-composer placeholder="Ask your calendar…"></bf-composer></aside>
<script type="module">${script}</script></body></html>`;
}

function result(events: CalEvent[], text: string) {
  return {
    content: [{ type: "text" as const, text }],
    structuredContent: { events },
  };
}

function makeServer(script: string) {
  const events = seedEvents();
  const server = new McpServer({ name: "calendar", version: "0.1.0" });
  registerAppResource(
    server,
    "Calendar",
    MAIN_URI,
    // `ui.entry` is the BlankFrame profile's marker for the entry view (spec §8.1).
    {
      description: "The calendar app",
      _meta: { ui: { entry: true } as Record<string, unknown> },
    },
    async () => ({
      contents: [
        { uri: MAIN_URI, mimeType: RESOURCE_MIME_TYPE, text: mainHtml(script) },
      ],
    }),
  );
  const ui = { ui: { resourceUri: MAIN_URI } };
  registerAppTool(
    server,
    "add_events",
    {
      description: "Add several events",
      inputSchema: z.object({ events: z.array(eventSchema) }),
      _meta: ui,
    },
    async ({ events: add }) => {
      add.forEach((e) => addOnce(events, e));
      return result(
        events,
        `Added ${add.length} event${add.length === 1 ? "" : "s"}: ${add.map((e) => e.title).join(", ")}`,
      );
    },
  );
  registerAppTool(
    server,
    "add_event",
    { description: "Add one event", inputSchema: eventSchema, _meta: ui },
    async (e) => {
      addOnce(events, e);
      return result(events, `Added ${e.title} on ${e.start}`);
    },
  );
  registerAppTool(
    server,
    "list_events",
    { description: "List events", inputSchema: z.object({}), _meta: ui },
    async () =>
      result(
        events,
        events.length
          ? events.map((e) => `${e.title} (${e.start} to ${e.end})`).join("; ")
          : "No events.",
      ),
  );
  return server;
}

export async function startCalendar() {
  const script = await bundle("mocks/ui/calendar-main.ts");
  const mcp = mcpEndpoint(() => makeServer(script));
  return serve(CALENDAR_PORT, async (req) => {
    const url = new URL(req.url);
    const pre = preflight(req, url.pathname.startsWith("/.well-known"));
    if (pre) return pre;
    if (url.pathname === "/.well-known/mcp/server-card.json")
      return json(req, serverCard, 200, true);
    if (url.pathname === "/mcp") return mcp(req);
    return json(req, { error: "not found" }, 404);
  });
}
