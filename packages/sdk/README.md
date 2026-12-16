# @blankframe/sdk

The page-side SDK for BlankFrame apps: run your agent through the
browser, ask for the user's context, use BlankFrame's microphone, take input
from the input bar, hand off to other apps. It's a thin wrapper over the MCP Apps
`App` class from `@modelcontextprotocol/ext-apps`, and every feature checks
whether the host offers it. The same page works as a plain fullscreen MCP App
in hosts that aren't BlankFrame.

For when and why to use each feature, read the
[developer guide](../../docs/developer-guide.md). This page is the API.

> **Not published yet.** In this repository, import from
> `packages/sdk/src/index.ts` (the mock apps do, and bundle with esbuild).
> The examples use the future package name.

## Connect

```ts
import { connect } from "@blankframe/sdk";

const client = await connect({
  name: "my-app",
  version: "1.0.0",
  fallback: { aguiUrl: "https://agent.my.app/agui", getToken: async () => myToken },
  autoResize: false,
});
```

| Option | Meaning |
|---|---|
| `name`, `version` | Your app, as reported to the host. |
| `fallback` | Optional. When the host has no `bf/agent`, `agent.run` POSTs AG-UI here directly. Your page then owns the history. |
| `autoResize` | Report your content size to the host. Use `true` for widgets, `false` (default) for full-surface pages. |

`connect` resolves once the MCP Apps handshake is done. Handlers for
notifications are registered before it, so nothing the host sends early is
lost.

## Feature detection

```ts
client.has("agent");   // also: "entry", "persistent", "input", "audio", "context", "apps", "notify"
client.hostContext;    // the MCP Apps host context (theme, display mode, …)
client.app;            // the underlying MCP Apps `App`, for anything not wrapped here
```

## Agent

```ts
const { runId, threadId } = await client.agent.run({
  threadId,                                   // omit to start a new thread
  messages: [{ role: "user", content: "hi" }], // new messages for this run only
  state,                                      // optional; defaults to the thread's last state
  tools,                                      // optional AG-UI frontend tools
  resume,                                     // answer an interrupt: [{ interruptId, status: "resolved" | "cancelled" }]
  forwardedProps,
});

const off = client.agent.onEvent(({ runId, threadId, event }) => { /* one AG-UI event */ });
await client.agent.cancel(runId);
const threads = await client.agent.threads();  // your own threads only
```

Runs on one thread are sequential. Wait for `RUN_FINISHED` or `RUN_ERROR`
before the next `run` on the same thread, or the host rejects it as busy.
Events can arrive before `run` resolves, so subscribe first.

## Context

```ts
const { granted, denied } = await client.context.request(["context.memory.read:music"], "To pick tracks you like");
const envelopes = await client.context.get();   // [{ v: "bf-context/0", scope, claims? | items? }]
client.onGrantsChanged((scopes) => { /* the user changed your grants */ });
```

Without the `context` feature, `request` denies everything and `get` returns `[]`.

## Audio

```ts
client.audio.supported();                       // the host offers live audio for this app
const r = await client.audio.start(threadId);   // { ok, error?, threadId? }; asks the user the first time
await client.audio.stop();
client.audio.onTranscript(({ role, text, final }) => { /* from your audio server, via the host */ });
```

The host captures the mic and streams it to the `audio.stream` URL in your
card. Your page never touches `getUserMedia`.

## Display, apps and messages

```ts
await client.requestImmersive();                // for other MCP Apps hosts; BlankFrame is already full screen
await client.openApp("Calendar");               // { ok }; needs apps.open or the user's say-so
await client.offerHandoff({ title, text, data, targetTags: ["calendar"] });  // { started }
await client.notify("Saved", "success");        // "info" | "success" | "warning"
await client.sendMessage("text");               // MCP Apps ui/message
await client.callTool("list_events", {});       // MCP Apps tools/call (browser-hosted apps)

client.onIntent((text) => { /* "open my app and …" from the user */ });
client.onToolResult((result) => { /* a tool result for this view */ });
client.onHostContext((ctx) => { /* theme, display mode, bf/accessibility */ });
```

Each `on…` returns a function that unsubscribes.
