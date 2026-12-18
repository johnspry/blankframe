// Forecast agent: adds an A2UI card to BlankFrame's chat. Level 1.
// The forecast is made up; the point is the card.
//
//   npx tsx examples/forecast-agent/server.ts
//   then add localhost:5102 and ask "weather in Lisbon".

import {
  aboutPage,
  json,
  lastUserText,
  preflight,
  serve,
  sse,
  verifyRequest,
  words,
} from "../_lib/http";

const PORT = 5102;
const ORIGIN = `http://localhost:${PORT}`;

const card = {
  name: "Forecast",
  description: "Five-day forecasts, as a card.",
  version: "1.0.0",
  supportedInterfaces: [],
  capabilities: {
    streaming: true,
    extensions: [
      {
        uri: "https://blankframe.dev/ext/app/v0",
        required: false,
        // #region level
        params: {
          mode: "app-hosted",
          transport: { agui: "/agui" },
          level: 1,
          scopes: { install: [], runtime: [] },
        },
        // #endregion level
      },
    ],
  },
  skills: [
    {
      id: "forecast",
      name: "Forecast",
      description: "Weather by city",
      tags: ["weather"],
    },
  ],
};

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];
const SKIES = ["Sunny", "Cloudy", "Showers", "Windy", "Clear"];

function forecastFor(city: string) {
  // Deterministic "weather", so the example is repeatable.
  const seed = [...city].reduce((n, c) => n + c.charCodeAt(0), 0);
  return DAYS.map((day, i) => ({
    day,
    sky: SKIES[(seed + i) % SKIES.length],
    high: 14 + ((seed + i * 3) % 12),
  }));
}

// #region a2ui
const BASIC_CATALOG =
  "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";

/** A2UI v1.0 messages: create a surface, describe its components, fill in data. */
function forecastCard(surfaceId: string, city: string) {
  const days = forecastFor(city);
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
            children: ["title", ...days.map((_, i) => `day${i}`)],
          },
          { id: "title", component: "Text", text: { "@path": "/title" } },
          // Each row reads its text from the data model below.
          ...days.map((_, i) => ({
            id: `day${i}`,
            component: "Text",
            text: { "@path": `/days/${i}` },
          })),
        ],
      },
    },
    {
      version: "1.0",
      updateDataModel: {
        surfaceId,
        path: "/",
        value: {
          title: `${city}: next five days`,
          days: days.map((d) => `${d.day}  ${d.sky}, ${d.high}°C`),
        },
      },
    },
  ];
}
// #endregion a2ui

async function* run(input: {
  threadId: string;
  runId: string;
  messages: { role: string; content?: unknown }[];
}) {
  const { threadId, runId } = input;
  yield { type: "RUN_STARTED", threadId, runId };
  const city = /weather (?:in|for) ([a-zA-Z .'-]+)/i
    .exec(lastUserText(input.messages))?.[1]
    ?.trim();
  if (!city) {
    yield* words(
      `m_${runId}`,
      "Ask me for the weather in a city, like “weather in Lisbon”.",
    );
  } else {
    // #region send
    yield* words(`m_${runId}`, `Here's the forecast for ${city}.`);
    // The card travels as an AG-UI CUSTOM event named "a2ui".
    yield {
      type: "CUSTOM",
      name: "a2ui",
      value: forecastCard(`forecast_${runId}`, city),
    };
    // #endregion send
  }
  yield { type: "RUN_FINISHED", threadId, runId, outcome: { type: "success" } };
}

serve(PORT, async (req) => {
  const url = new URL(req.url);
  const pre = preflight(req);
  if (pre) return pre;
  if (url.pathname === "/.well-known/agent-card.json")
    return json(req, card, { isPublic: true });
  if (url.pathname === "/agui" && req.method === "POST") {
    if (!(await verifyRequest(req, ORIGIN)))
      return json(req, { error: "invalid token" }, { status: 401 });
    return sse(req, run(await req.json()));
  }
  if (url.pathname === "/") return aboutPage(card.name, PORT, "cards");
  return json(req, { error: "not found" }, { status: 404 });
});
