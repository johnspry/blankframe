// Night Deck's own UI code. It uses the SDK and two blocks; everything else
// (layout, look, decks) is the app's.
import { connect } from "../../packages/sdk/src/index";
import { defineBlocks } from "../../packages/blocks/src/index";
import { applyPatch } from "../../lib/bf/jsonpatch";

const $ = (id: string) => document.getElementById(id)!;

/** Night Deck's agent: same host, port 4004 (the UI is served from 4005). */
function agentUrl() {
  const u = new URL(location.href);
  u.port = "4004";
  u.pathname = "/agui";
  u.search = "";
  return u.href;
}
let state: { bpm?: number; track?: string | null } = {};

function render() {
  $("bpm").textContent = state.bpm ? `${state.bpm} BPM` : "— BPM";
  $("track").textContent = state.track ? `Now: ${state.track}` : "No track";
  document.body.toggleAttribute("data-playing", Boolean(state.track));
}

const client = await connect({
  name: "night-deck",
  version: "0.3.0",
  // The agent lives on the next port along (4004 locally), on the same host.
  fallback: { aguiUrl: agentUrl() },
});
defineBlocks(client);

client.agent.onEvent(({ event }) => {
  if (event.type === "STATE_SNAPSHOT") state = event.snapshot as typeof state;
  if (event.type === "STATE_DELTA")
    state = applyPatch(state, event.delta as never) as typeof state;
  render();
});
client.audio.onTranscript((t) => {
  if (t.final && t.role === "assistant") {
    const m = /(\d{2,3}) BPM/.exec(t.text);
    if (m) state = { ...state, bpm: Number(m[1]) };
    render();
  }
});
client.onIntent((text) => {
  if (text)
    void client.agent.run({
      messages: [{ role: "user", content: text }],
      state,
    });
});

void client.input.configure({
  width: 520,
  placeholder: "Talk to the deck…",
  suggestions: ["play something", "faster"],
  theme: {
    background: "#1f0f33",
    foreground: "#f6edff",
    border: "#ff2bd6",
    accent: "#ff2bd6",
    accentForeground: "#14091f",
    radius: 12,
  },
});
$("share").addEventListener("click", async () => {
  const r = await client.context.request(
    ["context.memory.read:music"],
    "To pick tracks you like",
  );
  $("status").textContent = r.granted.length
    ? "Using your music taste."
    : "Okay, not using it.";
});

// The app's own account, separate from BlankFrame sign-in (spec §10.2).
const showUser = (u: string | null) =>
  ($("account").textContent = u ? `Night Deck: ${u}` : "Not signed in");
showUser(localStorage.getItem("nightdeck.user"));
window.addEventListener("message", (e) => {
  if (e.origin === location.origin && e.data?.type === "nightdeck-login")
    showUser(String(e.data.user));
});
$("login").addEventListener("click", () =>
  window.open("/login", "nightdeck-login", "width=420,height=520"),
);
render();
