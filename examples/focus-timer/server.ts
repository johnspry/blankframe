// Focus timer: a Level 2 app. It draws its whole surface (page.ts), runs its
// own agent (/agui), keeps the timer in shared state, and listens by voice
// through BlankFrame's microphone (/audio).
//
//   npx tsx examples/focus-timer/server.ts
//   then add localhost:5104 and type "start 25 minutes".

import path from "node:path";
import { WebSocketServer } from "ws";
import { bundle } from "../_lib/bundle";
import {
  BROWSER_ORIGIN,
  json,
  lastUserText,
  preflight,
  readContext,
  serve,
  sse,
  verifyRequest,
  verifyToken,
  words,
} from "../_lib/http";

const PORT = 5104;
const ORIGIN = `http://localhost:${PORT}`;

// #region card
const card = {
  name: "Focus timer",
  description: "A focus timer you can talk to.",
  version: "1.0.0",
  supportedInterfaces: [],
  capabilities: {
    streaming: true,
    extensions: [
      {
        uri: "https://blankframe.dev/ext/app/v0",
        required: false,
        params: {
          mode: "app-hosted",
          transport: { agui: "/agui" },
          level: 2,
          ui: { entry: `${ORIGIN}/` },
          audio: {
            input: ["stream"],
            formats: ["pcm16"],
            stream: `ws://localhost:${PORT}/audio`,
          },
          scopes: {
            install: [],
            runtime: ["context.memory.read:music", "audio.input"],
          },
        },
      },
    ],
  },
  skills: [
    {
      id: "focus",
      name: "Focus",
      description: "Runs focus sessions",
      tags: ["focus", "timer"],
    },
  ],
};
// #endregion card

// #region csp
// BlankFrame refuses to install a Level 2 app whose page doesn't send this.
const CSP = [
  "default-src 'self'",
  `connect-src 'self' ws://localhost:${PORT}`,
  "frame-src 'none'",
  "style-src 'self' 'unsafe-inline'",
  `frame-ancestors ${BROWSER_ORIGIN}`,
].join("; ");
// #endregion csp

// #region agent
interface RunInput {
  threadId: string;
  runId: string;
  messages: { role: string; content?: unknown }[];
  context?: { description: string; value: string }[];
  state?: { minutes?: number; running?: boolean };
}

async function* run(input: RunInput) {
  const { threadId, runId } = input;
  yield { type: "RUN_STARTED", threadId, runId };
  const text = lastUserText(input.messages);

  // BlankFrame sends back the state we left last time, so this server keeps none.
  if (input.state?.minutes === undefined)
    yield { type: "STATE_SNAPSHOT", snapshot: { minutes: 25, running: false } };

  const minutes = /(\d{1,3})\s*min/i.exec(text)?.[1];
  let reply: string;
  if (minutes) {
    yield {
      type: "STATE_DELTA",
      delta: [
        { op: "replace", path: "/minutes", value: Number(minutes) },
        { op: "replace", path: "/running", value: true },
      ],
    };
    reply = `Started a ${minutes} minute focus session.`;
    // Shared only if the user allowed it, and only what they marked shareable.
    const music = readContext(input.context)["context.memory.read:music"]
      ?.items?.[0]?.text;
    if (music)
      reply += ` Based on what you've shared (“${music}”), try something instrumental.`;
  } else if (/\b(stop|pause)\b/i.test(text)) {
    yield {
      type: "STATE_DELTA",
      delta: [{ op: "replace", path: "/running", value: false }],
    };
    reply = "Paused.";
  } else {
    reply = "Say “start 25 minutes” or “pause”.";
  }
  yield* words(`m_${runId}`, reply);
  yield { type: "RUN_FINISHED", threadId, runId, outcome: { type: "success" } };
}
// #endregion agent

const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Focus timer</title>
<style>
  body { margin: 0; font-family: system-ui; background: #10231c; color: #e8f5ee; display: grid; grid-template-rows: auto 1fr auto; height: 100vh; }
  header { display: flex; gap: .5rem; padding: 1rem 7.5rem 1rem 4.5rem; align-items: center; }
  header h1 { flex: 1; margin: 0; font-size: 1rem; letter-spacing: .2em; }
  button { font: inherit; background: #1d3d31; color: inherit; border: 1px solid #3d7a62; border-radius: 8px; padding: .4em .8em; }
  #clock { font-size: 6rem; text-align: center; align-self: center; font-variant-numeric: tabular-nums; }
  #status { text-align: center; opacity: .8; }
  footer { padding: 1rem 1rem 6.5rem; display: grid; gap: .5rem; max-width: 640px; width: 100%; margin: 0 auto; box-sizing: border-box; }
  bf-transcript { max-height: 30vh; overflow: auto; }
</style></head><body>
<header><h1>FOCUS</h1><button id="taste">Use my music taste</button></header>
<main><div id="clock" aria-live="polite">25:00</div><p id="status">Ready</p></main>
<footer><bf-transcript></bf-transcript></footer>
<script type="module" src="/page.js"></script></body></html>`;

const pageScript = await bundle(path.join(import.meta.dirname, "page.ts"));

// #region serve
const server = serve(PORT, async (req) => {
  const url = new URL(req.url);
  const pre = preflight(req);
  if (pre) return pre;
  if (url.pathname === "/.well-known/agent-card.json")
    return json(req, card, { isPublic: true });
  if (url.pathname === "/agui" && req.method === "POST") {
    if (!(await verifyRequest(req, ORIGIN)))
      return json(req, { error: "invalid token" }, { status: 401 });
    return sse(req, run((await req.json()) as RunInput));
  }
  // The page and its script both carry the CSP.
  if (url.pathname === "/")
    return new Response(PAGE, {
      headers: { "Content-Type": "text/html", "Content-Security-Policy": CSP },
    });
  if (url.pathname === "/page.js")
    return new Response(pageScript, {
      headers: {
        "Content-Type": "text/javascript",
        "Content-Security-Policy": CSP,
      },
    });
  return json(req, { error: "not found" }, { status: 404 });
});
// #endregion serve

// #region audio
// bf-audio/0: BlankFrame captures the mic and streams 16 kHz PCM16 here.
const wss = new WebSocketServer({
  server,
  path: "/audio",
  handleProtocols: (p) => (p.has("bf-audio.v0") ? "bf-audio.v0" : false),
});

wss.on("connection", (ws, req) => {
  if (req.headers.origin !== BROWSER_ORIGIN) return ws.close(1008, "origin");
  let verified = false;
  let frames = 0;
  const send = (m: object) => ws.send(JSON.stringify(m));

  ws.on("message", async (data, isBinary) => {
    if (!isBinary) {
      const msg = JSON.parse(data.toString());
      if (msg.type === "start") {
        try {
          await verifyToken(msg.token, ORIGIN); // the token is in the first message, never the URL
          verified = true;
          send({ type: "ready" });
        } catch {
          send({
            type: "error",
            code: "unauthorized",
            message: "Token rejected",
          });
          ws.close(1008, "unauthorized");
        }
      }
      return;
    }
    if (!verified) return; // drop audio until the token checks out
    // Each binary frame is 20 ms of audio. Feed them to your speech-to-text here.
    // This example pretends: after 1 s of audio it "hears" a fixed phrase.
    frames++;
    if (frames === 25)
      send({
        type: "transcript",
        role: "user",
        text: "start 10",
        final: false,
      });
    if (frames === 50) {
      send({
        type: "transcript",
        role: "user",
        text: "start 10 minutes",
        final: true,
      });
      frames = 0;
    }
  });
});
// #endregion audio
