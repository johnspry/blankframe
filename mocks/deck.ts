// Night Deck — app-hosted, Level 2 (spec §18). The DJ app owns the whole
// surface (UI on :4005), runs its own model (agent on :4004), keeps BPM in
// AG-UI shared state, takes live audio over `bf-audio/0` and has its own
// accounts alongside BlankFrame's sign-in.

import type http from "node:http";
import { WebSocketServer, type WebSocket } from "ws";
import {
  parseHostMessage,
  PCM16_BYTES_PER_FRAME,
  BF_AUDIO_SUBPROTOCOL,
} from "../lib/bf/audio";
import {
  BF_EXT,
  bundle,
  html,
  json,
  lastUserText,
  preflight,
  readContext,
  serve,
  sleep,
  sse,
  unauthorized,
  verifyHostToken,
  verifyHostTokenString,
  HOST_ORIGIN,
  originFor,
  wsOriginFor,
} from "./common";

export const DECK_AGENT_PORT = 4004;
export const DECK_UI_PORT = 4005;
const ORIGIN = originFor(DECK_AGENT_PORT);
const UI_ORIGIN = originFor(DECK_UI_PORT);
const MUSIC = "context.memory.read:music";

export const DECK_CSP = [
  "default-src 'self'",
  `connect-src 'self' ${ORIGIN} ${wsOriginFor(DECK_AGENT_PORT)}`,
  "frame-src 'none'",
  "img-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  `frame-ancestors ${HOST_ORIGIN}`,
].join("; ");

const card = {
  name: "Night Deck",
  description: "A DJ deck you can talk to.",
  version: "0.3.0",
  supportedInterfaces: [],
  capabilities: {
    streaming: true,
    extensions: [
      {
        uri: BF_EXT,
        description: "BlankFrame app",
        required: false,
        params: {
          mode: "app-hosted",
          transport: { agui: "/agui" },
          level: 2,
          ui: { entry: `${UI_ORIGIN}/`, allowedOrigins: [UI_ORIGIN] },
          audio: {
            input: ["stream"],
            formats: ["pcm16"],
            stream: `${wsOriginFor(DECK_AGENT_PORT)}/audio`,
          },
          auth: { oidc: "none", ownAccounts: true },
          models: [{ provider: "anthropic", model: "claude-sonnet-5-5" }],
          scopes: { install: [], runtime: [MUSIC, "audio.input"] },
          dataDeletion: `${ORIGIN}/privacy/delete`,
        },
      },
    ],
  },
  skills: [
    {
      id: "mix",
      name: "Mix",
      description: "Picks and mixes tracks",
      tags: ["music", "dj"],
    },
  ],
};

interface RunInput {
  threadId: string;
  runId: string;
  messages: { role: string; content?: unknown }[];
  context?: { description: string; value: string }[];
  state?: { bpm?: number; track?: string };
}

const TRACKS = [
  "Lowlight",
  "Night Bus",
  "Concrete Bloom",
  "Tidal",
  "Afterglow",
];

/** The deck's "model": rules over the request, with the music memory if shared. */
export function reply(
  text: string,
  bpm: number,
  taste?: string,
): { text: string; bpm: number; track?: string } {
  const set = /(\d{2,3})\s*bpm/i.exec(text);
  if (set)
    return { text: `Setting the tempo to ${set[1]} BPM.`, bpm: Number(set[1]) };
  if (/faster|up|energy/i.test(text))
    return { text: `Pushing it to ${bpm + 4} BPM.`, bpm: bpm + 4 };
  if (/slower|deeper|down/i.test(text))
    return {
      text: `Dropping to ${bpm - 4} BPM, something deeper.`,
      bpm: bpm - 4,
    };
  if (/play|start|mix|set/i.test(text)) {
    const track = TRACKS[Math.floor(Math.random() * TRACKS.length)];
    const t = taste
      ? ` You like deep house around 122, so I'm starting there.`
      : "";
    return { text: `Cueing “${track}”.${t}`, bpm: taste ? 122 : bpm, track };
  }
  return { text: "I can play something, change the tempo or go deeper.", bpm };
}

/** The deck's state per conversation, for runs that arrive without it (from the frame's bar). */
const deckState = new Map<string, { bpm: number; track: string | null }>();
/** The UI's own runs and the frame bar's runs can use different threads: fall back to this person's latest. */
const lastDeck = new Map<string, { bpm: number; track: string | null }>();

async function* run(input: RunInput, user: string) {
  const { threadId, runId } = input;
  yield { type: "RUN_STARTED", threadId, runId, protocolVersion: "1.0" };
  const known =
    input.state?.bpm !== undefined
      ? { bpm: input.state.bpm, track: input.state.track ?? null }
      : (deckState.get(threadId) ?? lastDeck.get(user));
  const bpm = known?.bpm ?? 120;
  // Runs from the frame's bar carry no state: send what the deck knows, so deltas have a base.
  if (input.state?.bpm === undefined)
    yield {
      type: "STATE_SNAPSHOT",
      snapshot: { bpm, track: known?.track ?? null },
    };
  const music = readContext(input.context)[MUSIC]?.items?.[0]?.text;
  const r = reply(lastUserText(input.messages), bpm, music);
  if (r.bpm !== bpm)
    yield {
      type: "STATE_DELTA",
      delta: [{ op: "replace", path: "/bpm", value: r.bpm }],
    };
  if (r.track)
    yield {
      type: "STATE_DELTA",
      delta: [{ op: "replace", path: "/track", value: r.track }],
    };
  const now = { bpm: r.bpm, track: r.track ?? known?.track ?? null };
  deckState.set(threadId, now);
  lastDeck.set(user, now);
  const messageId = `m_${runId}`;
  yield { type: "TEXT_MESSAGE_START", messageId, role: "assistant" };
  for (const w of r.text.split(/(?<= )/)) {
    yield { type: "TEXT_MESSAGE_CONTENT", messageId, delta: w };
    await sleep(10);
  }
  yield { type: "TEXT_MESSAGE_END", messageId };
  yield { type: "RUN_FINISHED", threadId, runId, outcome: { type: "success" } };
}

/** `bf-audio/0` server: verify the token in `start`, then "transcribe" frames. */
function attachAudio(server: http.Server) {
  const wss = new WebSocketServer({
    noServer: true,
    handleProtocols: (protocols) =>
      protocols.has(BF_AUDIO_SUBPROTOCOL) ? BF_AUDIO_SUBPROTOCOL : false,
  });
  server.on("upgrade", (req, socket, head) => {
    if (
      new URL(req.url ?? "/", ORIGIN).pathname !== "/audio" ||
      req.headers.origin !== HOST_ORIGIN
    ) {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => handleAudio(ws));
  });
}

const USER_SAYS = ["play", "play something", "play something deeper"];

function handleAudio(ws: WebSocket) {
  let started = false;
  let frames = 0;
  let bpm = 122;
  const send = (m: unknown) =>
    ws.readyState === ws.OPEN && ws.send(JSON.stringify(m));
  const fail = (code: string, message: string) => {
    send({ type: "error", code, message });
    ws.close(1008, code);
  };
  ws.on("message", async (data, isBinary) => {
    if (!isBinary) {
      let msg;
      try {
        msg = parseHostMessage(data.toString());
      } catch (e) {
        return fail("bad_message", (e as Error).message);
      }
      if (msg.type === "start") {
        try {
          await verifyHostTokenString(msg.token, ORIGIN);
        } catch {
          return fail("unauthorized", "token rejected");
        }
        started = true;
        send({ type: "ready", format: "pcm16" });
      } else if (msg.type === "stop") {
        ws.close(1000, "stopped");
      }
      return;
    }
    if (!started) return fail("not_started", "audio before start");
    const buf = data as Buffer;
    if (buf.byteLength % 2 !== 0 || buf.byteLength > PCM16_BYTES_PER_FRAME * 4)
      return fail("bad_frame", "unexpected frame size");
    frames++;
    // Every 25 frames (0.5 s) a partial; at 75 frames (1.5 s) the utterance ends.
    if (frames % 25 === 0 && frames < 75)
      send({
        type: "transcript",
        role: "user",
        text: USER_SAYS[frames / 25 - 1],
        final: false,
      });
    if (frames === 75) {
      send({
        type: "transcript",
        role: "user",
        text: USER_SAYS[2],
        final: true,
      });
      const r = reply(USER_SAYS[2], bpm);
      bpm = r.bpm;
      send({ type: "output.start", format: "pcm16" });
      send({
        type: "transcript",
        role: "assistant",
        text: r.text,
        final: true,
      });
      send({ type: "output.end" });
      frames = 0;
    }
  });
}

const LOGIN_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Night Deck sign-in</title>
<style>body{font-family:system-ui;background:#0b0b12;color:#eee;display:grid;place-items:center;height:100vh;margin:0}
button{font:inherit;padding:.6em 1.2em;border-radius:8px;border:0;background:#ff2bd6;color:#000}</style></head>
<body><main><h1>Night Deck account</h1><p>Signs in to Night Deck itself, not BlankFrame.</p>
<button id="go">Sign in as dj_sam</button></main>
<script>document.getElementById("go").onclick=()=>{const user="dj_sam";localStorage.setItem("nightdeck.user",user);
if(window.opener)window.opener.postMessage({type:"nightdeck-login",user},${JSON.stringify(UI_ORIGIN)});window.close();};</script></body></html>`;

const DECK_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Night Deck</title>
<link rel="stylesheet" href="/deck.css"></head><body>
<header><h1>NIGHT DECK</h1><span id="account">Not signed in</span><button id="login">Sign in to Night Deck</button></header>
<main>
  <section class="decks" aria-label="Decks">
    <div class="deck"><div class="platter" aria-hidden="true"></div><div class="label">A</div></div>
    <div class="readout"><div class="bpm" id="bpm" aria-live="polite">— BPM</div><div id="track">No track</div></div>
    <div class="deck"><div class="platter" aria-hidden="true"></div><div class="label">B</div></div>
  </section>
  <section class="controls">
    <button id="share">Use my music taste</button>
    <span id="status" role="status"></span>
  </section>
  <bf-transcript class="transcript"></bf-transcript>
  <bf-composer placeholder="Talk to the deck…"></bf-composer>
</main>
<script type="module" src="/deck.js"></script></body></html>`;

const DECK_CSS = `
:root{color-scheme:dark}body{margin:0;font-family:"Avenir Next",system-ui;background:radial-gradient(circle at 50% 0,#2a0f3d,#07070c 70%);color:#f2e9ff;min-height:100vh}
header{display:flex;align-items:center;gap:1rem;padding:1rem 7.5rem 1rem 4.5rem}h1{font-size:1.1rem;letter-spacing:.4em;margin:0;flex:1;color:#ff2bd6}
main{display:grid;gap:1rem;padding:0 1.5rem 9rem;max-width:900px;margin:0 auto}
.decks{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:1.5rem}
.deck{aspect-ratio:1;border-radius:50%;background:#14141f;border:2px solid #3b2a55;display:grid;place-items:center;position:relative}
.platter{width:80%;aspect-ratio:1;border-radius:50%;background:conic-gradient(from 0deg,transparent 0 12deg,rgb(255 43 214/.22) 28deg,transparent 52deg,transparent 192deg,rgb(57 243 255/.16) 208deg,transparent 232deg),repeating-radial-gradient(#111 0 2px,#1c1c28 2px 4px);animation:spin 1.8s linear infinite paused}
body[data-playing] .platter{animation-play-state:running}
body[data-playing] .deck{border-color:#ff2bd6;box-shadow:0 0 32px rgb(255 43 214/.25)}
.label{position:absolute;font-weight:700;color:#ff2bd6}
@keyframes spin{to{transform:rotate(360deg)}}@media (prefers-reduced-motion:reduce){.platter{animation:none}}
.readout{text-align:center}.bpm{font-size:2.6rem;font-variant-numeric:tabular-nums;color:#39f3ff}
.controls{display:flex;gap:.6rem;align-items:center}
button{font:inherit;background:#1f1630;color:#f2e9ff;border:1px solid #5b3b88;border-radius:8px;padding:.45em .9em;cursor:pointer}
.transcript{min-height:6rem;max-height:14rem;overflow:auto;background:#0e0e16;border-radius:10px;padding:.6rem}
bf-composer{--bf-composer-bg:#140f20;--bf-border:#5b3b88}`;

export async function startDeck() {
  const agent = await serve(DECK_AGENT_PORT, async (req) => {
    const url = new URL(req.url);
    const pre = preflight(req, url.pathname.startsWith("/.well-known"));
    if (pre) return pre;
    if (url.pathname === "/.well-known/agent-card.json")
      return json(req, card, 200, true);
    if (url.pathname === "/agui" && req.method === "POST") {
      let user: string;
      try {
        user = (await verifyHostToken(req, ORIGIN)).sub ?? "";
      } catch (e) {
        return unauthorized(req, (e as Error).message);
      }
      return sse(req, run((await req.json()) as RunInput, user));
    }
    if (url.pathname === "/privacy/delete") return json(req, { deleted: true });
    return json(req, { error: "not found" }, 404);
  });
  attachAudio(agent);
  const script = await bundle("mocks/ui/deck.ts");
  const ui = await serve(DECK_UI_PORT, (req) => {
    const { pathname } = new URL(req.url);
    const headers = { "Content-Security-Policy": DECK_CSP };
    if (pathname === "/") return html(DECK_PAGE, headers);
    if (pathname === "/deck.js")
      return new Response(script, {
        headers: { "Content-Type": "text/javascript", ...headers },
      });
    if (pathname === "/deck.css")
      return new Response(DECK_CSS, {
        headers: { "Content-Type": "text/css" },
      });
    if (pathname === "/login") return html(LOGIN_PAGE);
    return new Response("not found", { status: 404 });
  });
  return [agent, ui];
}
