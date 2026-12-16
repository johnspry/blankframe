// Trip planner — app-hosted, Level 1, A2A v1.0 JSON-RPC (spec §18).
// Exercises the A2A adapter, a signed Agent Card, an A2UI v1.0 itinerary,
// an MCP Apps map widget, OIDC one-tap and an A2A input-required interrupt.

import {
  BF_EXT,
  cardSigner,
  json,
  preflight,
  serve,
  sleep,
  unauthorized,
  verifyHostToken,
  cors,
  originFor,
} from "./common";

export const TRIP_PORT = 4002;
const ORIGIN = originFor(TRIP_PORT);
const A2UI_MIME = "application/json+a2ui";
const MCP_APP_MIME = "text/html;profile=mcp-app";
const RESUME_MIME = "application/vnd.blankframe.resume+json";
const BASIC_CATALOG =
  "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";

const baseCard = {
  name: "Trip planner",
  description: "Plans trips and itineraries.",
  version: "0.2.0",
  supportedInterfaces: [
    {
      url: `${ORIGIN}/a2a`,
      protocolBinding: "JSONRPC",
      tenant: "",
      protocolVersion: "1.0",
    },
  ],
  capabilities: {
    streaming: true,
    extensions: [
      {
        uri: BF_EXT,
        description: "BlankFrame app",
        required: false,
        params: {
          mode: "app-hosted",
          transport: { a2a: true },
          level: 1,
          ui: {
            opening: "start",
            page: {
              background: "#d9efea",
              foreground: "#0c3535",
              muted: "#245050",
              border: "#a5d3ca",
            },
            input: {
              width: 680,
              placeholder: "Where to next?",
              suggestions: ["Plan a trip to Japan", "Book the trains"],
              theme: {
                background: "#ffffff",
                foreground: "#0c3535",
                border: "#0b6e6e",
                accent: "#0b6e6e",
                accentForeground: "#ffffff",
                radius: 20,
              },
            },
          },
          auth: { oidc: "preferred", ownAccounts: false },
          models: [{ provider: "openai", model: "gpt-6-luna" }],
          scopes: {
            install: ["openid", "profile", "context.preferences.read"],
            runtime: ["context.memory.read:travel"],
          },
          dataDeletion: `${ORIGIN}/privacy/delete`,
        },
      },
    ],
  },
  defaultInputModes: ["text/plain"],
  defaultOutputModes: ["text/plain", A2UI_MIME, MCP_APP_MIME],
  skills: [
    {
      id: "plan",
      name: "Plan a trip",
      description: "Builds an itinerary",
      tags: ["travel", "itinerary"],
      examples: ["Plan Tokyo, Kyoto and Osaka"],
    },
  ],
};

const STOPS = [
  { city: "Tokyo", start: "2027-04-10", end: "2027-04-13", x: 300, y: 120 },
  { city: "Kyoto", start: "2027-04-13", end: "2027-04-16", x: 170, y: 190 },
  { city: "Osaka", start: "2027-04-16", end: "2027-04-19", x: 140, y: 215 },
];

function itineraryText() {
  return `Here's a plan for nine nights in Japan:\n${STOPS.map((s, i) => `${i + 1}. ${s.city} — ${s.start} to ${s.end}`).join("\n")}`;
}

/** The train legs between stops: what the card adds beyond the itinerary itself. */
const LEGS = [
  { route: "Tokyo → Kyoto", detail: "Shinkansen · 2h 15m · ¥14,170" },
  { route: "Kyoto → Osaka", detail: "Special Rapid · 30m · ¥580" },
];

function a2uiItinerary(surfaceId: string) {
  return [
    { version: "1.0", createSurface: { surfaceId, catalogId: BASIC_CATALOG } },
    {
      version: "1.0",
      updateComponents: {
        surfaceId,
        components: [
          { id: "root", component: "Card", child: "col" },
          {
            id: "col",
            component: "Column",
            children: ["title", ...LEGS.map((_, i) => `leg${i}`)],
          },
          { id: "title", component: "Text", text: "Trains" },
          ...LEGS.map((_, i) => ({
            id: `leg${i}`,
            component: "Text",
            text: { "@path": `/legs/${i}` },
          })),
        ],
      },
    },
    {
      version: "1.0",
      updateDataModel: {
        surfaceId,
        path: "/",
        value: { legs: LEGS.map((l) => `${l.route}   ${l.detail}`) },
      },
    },
  ];
}

function mapWidgetHtml() {
  const dots = STOPS.map(
    (s) =>
      `<circle cx="${s.x}" cy="${s.y}" r="6" fill="#b45309" stroke="#fff" stroke-width="2"/><text x="${s.x + 12}" y="${s.y - 6}" font-size="14" font-weight="600" fill="#fff" stroke="#0b4f4f" stroke-width="3" paint-order="stroke">${s.city}</text>`,
  ).join("");
  const route = STOPS.map((s) => `${s.x},${s.y}`).join(" ");
  return `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;font-family:system-ui,sans-serif;background:#0b4f4f;color:#fff}
header{display:flex;justify-content:space-between;align-items:baseline;gap:12px;padding:14px 16px 0}h2{font-size:16px;font-weight:600;margin:0}p{margin:0;font-size:13px}</style></head>
<body><header><h2>Japan, April</h2><p>3 stops, 9 nights</p></header><svg viewBox="60 20 340 225" width="100%" style="display:block;height:216px" role="img" aria-label="Map: Tokyo, Kyoto, Osaka">
<path d="M330 40 C360 90 330 130 300 150 C250 180 200 200 150 230 C120 245 100 230 110 210 C150 190 200 160 240 130 C280 100 300 60 330 40Z" fill="#d7e8df"/>
<polyline points="${route}" fill="none" stroke="#b45309" stroke-dasharray="6 5" stroke-width="2.5"/>${dots}</svg></body></html>`;
}

type Part = { text?: string; data?: unknown; mediaType?: string };
interface IncomingMessage {
  messageId?: string;
  contextId?: string;
  taskId?: string;
  parts?: Part[];
  metadata?: {
    "bf-context"?: {
      scope: string;
      claims?: Record<string, string>;
      items?: { text: string }[];
    }[];
  };
}

const pendingBookings = new Set<string>();

async function* respond(rpcId: unknown, message: IncomingMessage) {
  const contextId = message.contextId ?? "ctx";
  const result = (r: unknown) => ({ jsonrpc: "2.0", id: rpcId, result: r });
  const agentMessage = (parts: Part[], taskId = "") => ({
    messageId: `m_${Math.random().toString(36).slice(2)}`,
    contextId,
    taskId,
    role: "ROLE_AGENT",
    parts,
  });

  const resume = message.parts?.find((p) => p.mediaType === RESUME_MIME)
    ?.data as { interruptId?: string; status?: string } | undefined;
  if (resume && message.taskId && pendingBookings.has(message.taskId)) {
    pendingBookings.delete(message.taskId);
    const taskId = message.taskId;
    const text =
      resume.status === "resolved"
        ? "Booked the trains (pretend). Have a great trip!"
        : "No problem, nothing was booked.";
    yield result({
      statusUpdate: {
        taskId,
        contextId,
        status: {
          state: "TASK_STATE_COMPLETED",
          message: agentMessage([{ text }], taskId),
        },
      },
    });
    return;
  }

  const text = (message.parts ?? []).map((p) => p.text ?? "").join(" ");
  const ctx = message.metadata?.["bf-context"] ?? [];
  const name = ctx.find((c) => c.scope === "profile")?.claims?.name;
  const travelPrefs =
    ctx
      .find((c) => c.scope === "context.memory.read:travel")
      ?.items?.map((i) => i.text) ?? [];
  const taskId = `task_${Math.random().toString(36).slice(2)}`;
  yield result({
    task: { id: taskId, contextId, status: { state: "TASK_STATE_WORKING" } },
  });
  await sleep(50);

  if (text.trim() === "start") {
    yield result({
      message: agentMessage([{ text: "Your next trip:" }], taskId),
    });
    yield result({
      artifactUpdate: {
        taskId,
        contextId,
        artifact: {
          artifactId: "next-trip",
          parts: [
            {
              data: {
                uri: "ui://trip/map",
                html: mapWidgetHtml(),
                title: "Next trip",
              },
              mediaType: MCP_APP_MIME,
            },
          ],
        },
      },
    });
    yield result({
      statusUpdate: {
        taskId,
        contextId,
        status: { state: "TASK_STATE_COMPLETED" },
      },
    });
    return;
  }

  if (/\b(book|reserve)\b/i.test(text)) {
    pendingBookings.add(taskId);
    yield result({
      statusUpdate: {
        taskId,
        contextId,
        status: {
          state: "TASK_STATE_INPUT_REQUIRED",
          message: agentMessage(
            [{ text: "Book the three train legs for ¥38,400?" }],
            taskId,
          ),
        },
      },
    });
    return;
  }
  if (/japan|tokyo|kyoto|osaka|trip|itinerary/i.test(text)) {
    const greet = name ? `Sure, ${name}! ` : "Sure! ";
    const pref = travelPrefs.length
      ? `\nI've noted: ${travelPrefs.join(" ")}`
      : "";
    yield result({
      message: agentMessage(
        [{ text: `${greet}${itineraryText()}${pref}` }],
        taskId,
      ),
    });
    yield result({
      artifactUpdate: {
        taskId,
        contextId,
        artifact: {
          artifactId: "itinerary",
          // The map is already on screen from the opening, so the reply adds only the trains.
          parts: [
            {
              data: a2uiItinerary(`itinerary-${taskId}`),
              mediaType: A2UI_MIME,
            },
          ],
        },
      },
    });
  } else {
    yield result({
      message: agentMessage(
        [{ text: `${name ? `Hi ${name}. ` : ""}Where would you like to go?` }],
        taskId,
      ),
    });
  }
  yield result({
    statusUpdate: {
      taskId,
      contextId,
      status: { state: "TASK_STATE_COMPLETED" },
    },
  });
}

export async function startTrip() {
  const signer = await cardSigner(ORIGIN);
  const card = await signer.sign(baseCard);
  return serve(TRIP_PORT, async (req) => {
    const url = new URL(req.url);
    const pre = preflight(req, url.pathname.startsWith("/.well-known"));
    if (pre) return pre;
    if (url.pathname === "/.well-known/agent-card.json")
      return json(req, card, 200, true);
    if (url.pathname === "/.well-known/jwks.json")
      return json(req, signer.jwks, 200, true);
    if (url.pathname === "/privacy/delete")
      return new Response(
        "Mock: your Trip planner data would be deleted here.",
      );
    if (url.pathname === "/a2a" && req.method === "POST") {
      try {
        await verifyHostToken(req, ORIGIN);
      } catch (e) {
        return unauthorized(req, (e as Error).message);
      }
      const rpc = (await req.json()) as {
        id: unknown;
        method: string;
        params?: { message?: IncomingMessage };
      };
      if (rpc.method !== "SendStreamingMessage" || !rpc.params?.message) {
        return json(req, {
          jsonrpc: "2.0",
          id: rpc.id,
          error: { code: -32601, message: "Method not found" },
        });
      }
      const encoder = new TextEncoder();
      const body = new ReadableStream<Uint8Array>({
        async start(c) {
          for await (const e of respond(rpc.id, rpc.params!.message!))
            c.enqueue(encoder.encode(`data: ${JSON.stringify(e)}\n\n`));
          c.close();
        },
      });
      return new Response(body, {
        headers: { "Content-Type": "text/event-stream", ...cors(req) },
      });
    }
    return json(req, { error: "not found" }, 404);
  });
}
