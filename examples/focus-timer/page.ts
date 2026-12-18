// The focus timer's own page. It runs inside BlankFrame's frame and
// talks to it with the SDK. Everything you see is the app's.

// #region connect
import { connect } from "../../packages/sdk/src/index";
import { defineBlocks, onThread } from "../../packages/blocks/src/index";
import { applyPatch } from "../../lib/bf/jsonpatch";

const client = await connect({ name: "focus-timer", version: "1.0.0" });
defineBlocks(client); // BlankFrame's input bar now runs the agent, and <bf-transcript> shows it
// #endregion connect

const $ = (id: string) => document.getElementById(id)!;

// #region state
let state: { minutes?: number; running?: boolean } = {};
let endsAt = 0;

client.agent.onEvent(({ event }) => {
  if (event.type === "STATE_SNAPSHOT") state = event.snapshot as typeof state;
  if (event.type === "STATE_DELTA")
    state = applyPatch(state, event.delta as never);
  if (event.type === "STATE_SNAPSHOT" || event.type === "STATE_DELTA") {
    endsAt = state.running ? Date.now() + (state.minutes ?? 25) * 60_000 : 0;
    render();
  }
});
// #endregion state

function render() {
  const left = endsAt
    ? Math.max(0, endsAt - Date.now())
    : (state.minutes ?? 25) * 60_000;
  const s = Math.round(left / 1000);
  $("clock").textContent =
    `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  $("status").textContent = state.running ? "Focusing" : "Ready";
}
setInterval(render, 1000);

// #region voice
// The audio server transcribes; the page turns what was heard into a turn
// on the same thread as what's typed, so the timer state carries over.
let threadId: string | undefined;
onThread((id) => (threadId = id));

client.audio.onTranscript(({ role, text, final }) => {
  if (role !== "user" || !final) return;
  client.agent
    .run({ threadId, messages: [{ role: "user", content: text }] })
    .catch((e) => console.warn(e));
});
// #endregion voice

// #region context
$("taste").addEventListener("click", async () => {
  const { granted } = await client.context.request(
    ["context.memory.read:music"],
    "To suggest focus music",
  );
  $("taste").textContent = granted.length
    ? "Using your music taste"
    : "Use my music taste";
});
// #endregion context

// #region input
// BlankFrame draws the input bar. Make it look like part of your page.
void client.input.configure({
  width: 560,
  placeholder: "Start 25 minutes…",
  theme: {
    background: "#14241d",
    foreground: "#e6f4ec",
    border: "#3d7a62",
    accent: "#3d7a62",
    accentForeground: "#ffffff",
    radius: 12,
  },
});
// #endregion input
