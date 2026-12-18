# Building apps for BlankFrame

**Status:** proof of concept. BlankFrame is an idea being explored in the
open: everything here runs on your own computer against pretend services,
and there's no live BlankFrame to publish an app to yet. Read this guide as
an example of how building for it would work. It matches the code in this
repository; the design behind it is in [blankframe-spec.md](blankframe-spec.md).
Where they differ, the code and this guide describe what works today.

BlankFrame is a browser for agent apps. You build the app (its agent,
its model, its interface); BlankFrame provides the frame around it: install,
the user's identity and shared context, permissions, audio, a local history
and a BlankFrame assistant. Everything an app speaks is an open standard:
[AG-UI](https://docs.ag-ui.com) or [A2A](https://a2a-protocol.org) for the
conversation, [MCP](https://modelcontextprotocol.io) for tools, and [MCP
Apps](https://github.com/modelcontextprotocol/ext-apps) and
[A2UI](https://a2ui.org) for interface. BlankFrame adds one optional
card extension and a few optional bridge methods (`bf/*`) on top.

Prefer to learn by building? BlankFrame serves step-by-step guides at
`/docs`, built around the runnable apps in [`examples/`](../examples)
(`npm run examples`). This document is the complete reference behind them.
Working with an AI? `/docs/ai` has a prompt to paste, and `/llms.txt` and
`/api/docs` serve this guide and the examples as plain text. `/api/mcp` offers
the same as an MCP server.

- [1. Choose your app's shape](#1-choose-your-apps-shape)
- [2. Quick start](#2-quick-start)
- [3. The app card](#3-the-app-card)
- [4. Level 0: a chat agent](#4-level-0-a-chat-agent)
- [5. Level 1: adding interface to the chat](#5-level-1-adding-interface-to-the-chat)
- [6. Level 2: owning the whole surface](#6-level-2-owning-the-whole-surface)
- [7. Identity and tokens](#7-identity-and-tokens)
- [8. User context and permissions](#8-user-context-and-permissions)
- [9. Live audio](#9-live-audio)
- [10. Handoffs, intents and notifications](#10-handoffs-intents-and-notifications)
- [11. Testing locally](#11-testing-locally)
- [12. Reference](#12-reference)

---

## 1. Choose your app's shape

Two questions decide everything else.

**Whose model runs the conversation?**

| Mode | You provide | The user's model | Typical transport |
|---|---|---|---|
| **App-hosted** | An agent with its own model | Not involved | AG-UI or A2A |
| **Browser-hosted** | Tools only (an MCP server) | Calls your tools | MCP (Streamable HTTP) |

Pick app-hosted when you've tuned prompts or chosen a model and want to
control it. BlankFrame never swaps your model. Pick browser-hosted when you
already have an MCP server, or your app is mostly data and actions.

**How much of the screen do you draw?**

| Level | What the user sees | You build |
|---|---|---|
| **0** | BlankFrame's default chat | Text only |
| **1** | The default chat, plus your interface inside it | A2UI cards and/or MCP Apps widgets |
| **2** | Your interface fills the app area | A web page (or an MCP Apps resource) |

Any mode works with any level. The five mock apps in [`mocks/`](../mocks)
cover the useful combinations and are written to be copied:

| Mock | Mode | Level | Transport | Start from it if you want… |
|---|---|---|---|---|
| [Echo](../mocks/echo.ts) | app-hosted | 0 | AG-UI | the smallest possible agent |
| [Trip planner](../mocks/trip.ts) | app-hosted | 1 | A2A | A2A, A2UI cards, an MCP Apps widget, a signed card |
| [Notes](../mocks/notes.ts) | browser-hosted | 1 | MCP | an existing MCP server, with a widget |
| [Night Deck](../mocks/deck.ts) | app-hosted | 2 | AG-UI + audio | your own full UI, shared state, live audio |
| [Calendar](../mocks/calendar.ts) | browser-hosted | 2 | MCP | a full UI driven by the user's model |

---

## 2. Quick start

Run BlankFrame and the mock apps:

```bash
npm install
```

```bash
npm run dev:all
```

Open http://localhost:3000/demo. The icon at the top left opens the menu: click
**Sign in** there, then add a demo app. You can also type an app's address
(for example `localhost:4001`) into the input bar.

To try your own app, serve an Agent Card at
`/.well-known/agent-card.json` on its origin and type that origin into the
input bar. During the mock phase `http://localhost` is allowed; everywhere
else apps must use HTTPS.

The smallest working app is [examples/hello-agent/server.ts](../examples/hello-agent/server.ts), about 100 lines.

---

## 3. The app card

Users install an app by typing its address. BlankFrame looks, in order, for:

1. an A2A Agent Card at `/.well-known/agent-card.json` (or the older
   `/.well-known/agent.json`);
2. an MCP Server Card at `/.well-known/mcp/server-card.json`;
3. a bare MCP endpoint, if the address has a path (for example
   `https://notes.example/mcp`). It installs as browser-hosted, Level 1.

The app's identity is the **origin the card was served from**. Grants,
history and tokens are all tied to it.

Cards must be readable cross-origin (`Access-Control-Allow-Origin: *`).
They're public documents.

### Agent Card (app-hosted apps)

A standard A2A v1.0 Agent Card, plus the BlankFrame extension in
`capabilities.extensions`:

```json
{
  "name": "Trip planner",
  "description": "Plans trips and itineraries.",
  "version": "0.2.0",
  "supportedInterfaces": [
    { "url": "https://trips.example/a2a", "protocolBinding": "JSONRPC", "protocolVersion": "1.0" }
  ],
  "capabilities": {
    "streaming": true,
    "extensions": [
      {
        "uri": "https://blankframe.dev/ext/app/v0",
        "required": false,
        "params": {
          "mode": "app-hosted",
          "transport": { "a2a": true },
          "level": 1,
          "auth": { "oidc": "preferred", "ownAccounts": false },
          "models": [{ "provider": "openai", "model": "gpt-6-luna" }],
          "scopes": {
            "install": ["openid", "profile"],
            "runtime": ["context.memory.read:travel"]
          },
          "dataDeletion": "https://trips.example/privacy/delete"
        }
      }
    ]
  },
  "skills": [{ "id": "plan", "name": "Plan a trip", "description": "Builds an itinerary", "tags": ["travel"] }]
}
```

For an AG-UI agent, leave `supportedInterfaces` empty and set
`"transport": { "agui": "/agui" }` (a path on your origin, or a full URL).

The extension is optional (`required: false`). Without it, an Agent Card with
a JSON-RPC interface installs as an app-hosted Level 0 A2A app.

### MCP Server Card (browser-hosted apps)

```json
{
  "name": "dev.example/calendar",
  "title": "Calendar",
  "description": "Your calendar.",
  "version": "0.1.0",
  "remotes": [{ "type": "streamable-http", "url": "https://cal.example/mcp" }],
  "skills": [{ "id": "calendar", "name": "Calendar", "description": "Adds events", "tags": ["calendar"] }],
  "_meta": {
    "https://blankframe.dev/ext/app/v0": {
      "level": 2,
      "ui": { "entry": "ui://calendar/main" },
      "scopes": { "install": ["handoff.receive"], "runtime": [] }
    }
  }
}
```

The extension lives in `_meta` under the same URI. Browser-hosted apps can't
declare `models`: the user picks the model, and BlankFrame ignores the field.

### Extension fields

| Field | Values | Notes |
|---|---|---|
| `mode` | `app-hosted` \| `browser-hosted` | Must match the transport: MCP is browser-hosted, AG-UI and A2A are app-hosted. |
| `level` | `0` \| `1` \| `2` | Level 2 requires `ui.entry`. |
| `transport` | `{ agui: url }` \| `{ a2a: true \| url }` \| `{ mcp: url }` | Agent Cards only. Relative URLs resolve against the card. |
| `ui.entry` | `https://…` page or `ui://…` resource | Level 2 only. See [§6](#6-level-2-owning-the-whole-surface). |
| `ui.allowedOrigins` | origins | Other origins your page loads from or connects to. Must match your CSP. |
| `ui.themeAware` | boolean | If true, BlankFrame sends its accent colour in the host context. |
| `ui.input` | object | How the input bar looks and what it suggests. See [Making the bar yours](#making-the-bar-yours). |
| `ui.page` | `{ background, foreground, muted?, border? }` | Levels 0 and 1. Colours for the chat page. See [§4](#your-chats-colours-and-first-screen). |
| `ui.opening` | string | Levels 0 and 1, app-hosted. Sent to your agent, unseen, when your app first opens. See [§4](#your-chats-colours-and-first-screen). |
| `ui.openingTool` | tool name | Levels 0 and 1, browser-hosted. A read-only tool called when your app first opens. See [§4](#your-chats-colours-and-first-screen). |
| `audio` | `{ input: ["stream"], formats: ["pcm16"], stream: "wss://…" }` | See [§9](#9-live-audio). |
| `auth.oidc` | `none` \| `preferred` \| `required` | Whether you want the user's browser sign-in. See [§7](#7-identity-and-tokens). |
| `auth.ownAccounts` | boolean | You also have your own sign-in. Shown to the user at install. |
| `models` | `[{ provider, model }]` | App-hosted only. Informational. The install screen just says the app uses its own AI. |
| `scopes.install` | scopes | Asked for at install. The user can untick each one. |
| `scopes.runtime` | scopes | Listed at install, asked for only when you request them. |
| `dataDeletion` | URL | Where users ask you to delete their data. Linked when they remove your app or turn off sharing. |
| `icons` | `[{ src, sizes }]` | Optional. |

### Signing your card (optional, recommended)

Any tampering with a signed card blocks the install. Sign with JWS (ES256) over the [RFC 8785](https://www.rfc-editor.org/rfc/rfc8785)
canonical JSON of the card without its `signatures` field. Publish the key at
a `jku` **on the card's own origin**:

```json
"signatures": [{ "protected": "<base64url JWS header with alg, kid, jku>", "signature": "<base64url>" }]
```

[`cardSigner` in mocks/common.ts](../mocks/common.ts) is a complete example
using `jose`.

### Look-alike protection

BlankFrame always shows your origin, in punycode if it isn't plain ASCII. It
warns when an address looks like one the user already has (`paypa1.com` vs
`paypal.com`). There's no registry: your origin and your signature are your
identity.

---

## 4. Level 0: a chat agent

BlankFrame draws the conversation; you stream text back.

### AG-UI

BlankFrame `POST`s an AG-UI 1.0 `RunAgentInput` to your endpoint with
`Accept: text/event-stream` and a bearer token, and reads AG-UI events back
as server-sent events:

```ts
// POST /agui   (see mocks/echo.ts for the full version)
const claims = await verifyHostToken(req, MY_ORIGIN);   // §7
const input = await req.json();                         // RunAgentInput
return sse(req, (async function* () {
  yield { type: "RUN_STARTED", threadId: input.threadId, runId: input.runId };
  yield { type: "TEXT_MESSAGE_START", messageId: "m1", role: "assistant" };
  yield { type: "TEXT_MESSAGE_CONTENT", messageId: "m1", delta: "Hello!" };
  yield { type: "TEXT_MESSAGE_END", messageId: "m1" };
  yield { type: "RUN_FINISHED", threadId: input.threadId, runId: input.runId, outcome: { type: "success" } };
})());
```

What you receive:

- `messages`: the whole thread so far. BlankFrame keeps the history, so
  your agent can be stateless.
- `state`: the last shared state for this thread (see [§6](#shared-state)).
- `context`: only what the user has granted you, as `bf-context:*` entries
  (see [§8](#8-user-context-and-permissions)).
- `resume`: set when the user answers an interrupt.

CORS: allow BlankFrame's origin (only), with the `Authorization` header.

### A2A

BlankFrame calls `SendStreamingMessage` (JSON-RPC 2.0, `A2A-Version: 1.0`,
bearer token) with only the newest user message. A2A agents keep their own
history per `contextId`, which is BlankFrame's thread id. Stream back
`StreamResponse` objects: `message`, `task`, `statusUpdate` or
`artifactUpdate`. Granted user context arrives in
`message.metadata["bf-context"]`. Echo the JSON-RPC `id` you were sent; the
browser rejects frames that don't match.

### Asking the user a question (interrupts)

To pause and ask for a yes or no (for example, before deleting or booking):

- **AG-UI:** end the run with an interrupt outcome. BlankFrame shows a card
  with **Yes** and **No**:

  ```ts
  yield {
    type: "RUN_FINISHED", threadId, runId,
    outcome: { type: "interrupt", interrupts: [{ id: "int_1", reason: "confirmation", message: "Delete everything?" }] },
  };
  ```

  The answer starts a new run with
  `resume: [{ interruptId: "int_1", status: "resolved" | "cancelled" }]`.

- **A2A:** set the task to `TASK_STATE_INPUT_REQUIRED` with a message. The
  answer comes back on the same `taskId` as a data part with media type
  `application/vnd.blankframe.resume+json` and the same
  `{ interruptId, status }` shape.

### Your chat's colours and first screen

BlankFrame doesn't show your app's name on the page, and an app with no opening
starts empty. To look like your own product from the first moment, add these
to `ui` in your card. They work at Levels 0 and 1:

```json
"ui": {
  "openingTool": "list_notes",
  "page": { "background": "#fdf3d7", "foreground": "#3b2a05", "muted": "#6b5310", "border": "#e7cf8e" },
  "input": { "theme": { "background": "#ffffff", "foreground": "#3b2a05", "border": "#b45309", "accent": "#b45309", "accentForeground": "#ffffff" } }
}
```

- **`page`** colours the whole chat. Text and background need at least 4.5:1
  contrast, or the colours are ignored.
- **`opening`** (app-hosted) is sent to your agent as a user message when your
  app first opens, up to 200 characters. The person doesn't see it, but they see
  your reply.
- **`openingTool`** (browser-hosted) names a tool to call, with no arguments,
  when your app first opens. Its widget appears in the chat. Mark the tool
  read-only with `annotations: { readOnlyHint: true }`, or it won't be called.
  The person's model isn't involved, so this costs them nothing.

The person hasn't asked for anything yet, so an opening is limited. It gets none
of their shared context, isn't saved to their transcript or thread history, and
can't ask them a question. If it fails, nothing is shown. Don't rely on it to set
up a conversation: your first real message arrives without it.

BlankFrame re-reads these fields and `ui.input` from your card each time it
starts, so existing users get your new look without reinstalling.

---

## 5. Level 1: adding interface to the chat

Add interface inside the default chat in either or both of two standard ways.

### A2UI cards

Declarative components BlankFrame renders in its own style: good for
results, lists and forms that should look native. Send A2UI **v1.0** messages
with the basic catalog.

- **A2A:** a data part with media type `application/json+a2ui` whose data is
  an array of A2UI messages.
- **AG-UI:** a `CUSTOM` event with `name: "a2ui"` and the array as `value`.

```json
[
  { "version": "1.0", "createSurface": { "surfaceId": "trip", "catalogId": "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json" } },
  { "version": "1.0", "updateComponents": { "surfaceId": "trip", "components": [
    { "id": "root", "component": "Card", "child": "col" },
    { "id": "col", "component": "Column", "children": ["title", "stop0"] },
    { "id": "title", "component": "Text", "text": "Itinerary" },
    { "id": "stop0", "component": "Text", "text": { "@path": "/stops/0" } }
  ] } },
  { "version": "1.0", "updateDataModel": { "surfaceId": "trip", "path": "/", "value": { "stops": ["Tokyo 10–13 April"] } } }
]
```

The renderer validates messages strictly: an unknown property value
(for example `"variant": "h3"` on `Text`, which only allows `caption` or
`body`) rejects the batch. Check your web browser's console if a card renders empty.

### MCP Apps widgets

Your own HTML, in a sandboxed frame with an opaque origin: good when you need
full control of a piece of UI (a map, a chart, a player).

- **MCP (browser-hosted):** register a tool with `_meta.ui.resourceUri`
  pointing at a `ui://` resource with MIME type `text/html;profile=mcp-app`.
  When the user's model calls the tool, BlankFrame renders the resource and
  sends it the tool input and result. Use `registerAppTool` and
  `registerAppResource` from `@modelcontextprotocol/ext-apps/server`. See
  [mocks/notes.ts](../mocks/notes.ts).
- **A2A:** a data part with media type `text/html;profile=mcp-app` and data
  `{ uri, html, title }`. See the map in [mocks/trip.ts](../mocks/trip.ts).
- **AG-UI:** a `CUSTOM` event with `name: "mcp-app"` and the same value.

Inside the widget, use the standard MCP Apps `App` class to receive data and
report your size:

```ts
import { App } from "@modelcontextprotocol/ext-apps";

const app = new App({ name: "notes-widget", version: "1.0.0" }, {}, { autoResize: true });
app.ontoolresult = (result) => render(result.structuredContent);
await app.connect();
```

Widgets that don't connect still render, at a default height of 280px.

Widget frames get `sandbox="allow-scripts allow-forms"`: no same-origin
access, no storage, no popups. Bundle everything inline; don't fetch from
your server unless the user's MCP session proxies it.

---

## 6. Level 2: owning the whole surface

At Level 2 your interface fills the screen. BlankFrame adds only the input
bar, a faint menu icon at the top left and its own dialogs. Leave room for
them: about 100px at the bottom and 70px to the left of your header. While demo
labels are on, also leave about 140px at the bottom and 120px at the top right
([§11](#11-testing-locally)). Your view
stays loaded while the user switches to other apps, and switching dissolves
one interface into the next with no reload.

### Two ways to ship the page

| `ui.entry` | Served from | Frame sandbox | Use when |
|---|---|---|---|
| `https://your.app/…` | Your origin | `allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox` | App-hosted apps; you need your own storage, cookies or popup sign-in |
| `ui://…` MCP resource | Your MCP server | `allow-scripts allow-forms` (opaque origin) | Browser-hosted apps; everything goes through the bridge |

For a `ui://` entry, mark the resource with `_meta: { ui: { entry: true } }`,
or name it in the card's `ui.entry`. Link your tools to it with
`_meta.ui.resourceUri`, and every later tool result is delivered to your
live view (see [mocks/calendar.ts](../mocks/calendar.ts)).

### Required: a Content-Security-Policy header (https entries)

BlankFrame fetches your entry page at install and **blocks the install**
unless its `Content-Security-Policy` header:

- includes BlankFrame's origin in `frame-ancestors`;
- sets `connect-src` and `frame-src` (or `default-src`) to nothing broader
  than your own origin, your declared `ui.allowedOrigins`, your agent
  endpoint and your audio stream origin. No wildcards and no bare schemes
  (`https:`, `wss:`).

Night Deck's header, as an example:

```text
default-src 'self'; connect-src 'self' https://agent.deck.example wss://agent.deck.example;
frame-src 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline';
frame-ancestors https://browser.example
```

This is what lets a user trust that your page talks only to the servers your
card declared.

### Talking to BlankFrame: the SDK

Inside your page, use [`@blankframe/sdk`](../packages/sdk/README.md). It's a
thin wrapper over the MCP Apps `App` class, so your page also runs as a plain
fullscreen MCP App in other hosts.
The SDK isn't published yet: in this repository, import it from
`packages/sdk/src/index.ts` and bundle your page.

```ts
import { connect } from "@blankframe/sdk";

const client = await connect({
  name: "night-deck",
  version: "1.0.0",
  // Only used if the host has no `bf/agent`: talk to your AG-UI endpoint directly.
  fallback: { aguiUrl: "https://agent.deck.example/agui" },
});

client.agent.onEvent(({ event }) => {
  if (event.type === "TEXT_MESSAGE_CONTENT") append(event.delta);
});
const { threadId } = await client.agent.run({ messages: [{ role: "user", content: "play something" }] });
```

Runs go through BlankFrame, not straight to your server, so the user gets
local history, granted context reaches your agent and the frame can show
what's happening. For browser-hosted apps the same call runs the **user's**
model with your MCP tools.

One run per thread at a time. Start the next turn once you've seen
`RUN_FINISHED` or `RUN_ERROR`; BlankFrame frees the thread before that event
reaches you. `defineBlocks` queues for you.

### Input: the bar is BlankFrame's

People type, talk and attach files through one input bar that BlankFrame draws
outside your page. It's how BlankFrame knows whether a message is for you or
for the user's agent, so it's always there, and **you must not add your own
free-form input to an AI**. If your service has a chat, keep the whole history
and draw it however you like, and take the input from the bar. Your buttons,
sliders, forms and search fields are yours as usual.

```ts
client.input.onInput(({ text, files }) => {
  client.agent.run({ messages: [{ role: "user", content: text }] });
});
```

You only receive what's routed to you, after it's sent. You never see
keystrokes, or requests like "open calendar" that are meant for BlankFrame. A
file reaches you only after the user approves sharing it, as
`{ name, type, size, dataUrl }`.

At Levels 0 and 1, BlankFrame's chat does this for you: a message starts a run,
and any files are in `forwardedProps.files`.

### Making the bar yours

You can move, resize and restyle the bar, but not hide or collapse it:

```ts
await client.input.configure({
  width: 520,                                    // 320 to 960
  placement: { x: "center", y: "bottom" },       // left, center or right; top or bottom
  placeholder: "Talk to the deck…",
  suggestions: ["play something", "faster"],     // up to 4, shown when the bar is clicked
  theme: { background: "#1f0f33", foreground: "#f6edff", border: "#ff2bd6", accent: "#ff2bd6", accentForeground: "#14091f", radius: 12 },
});
```

Colours are `#rrggbb`. A text colour and background below 4.5:1 contrast are
ignored, and so are an accent and its text. At Levels 0 and 1, which have no
page, put the same object in your card as `ui.input`.

Suggestions are things a person could say to you. Picking one goes through
BlankFrame's router like anything typed. In this build they only appear while
demo labels are on, and those labels replace your placeholder with "Click here".

### Building blocks (optional)

[`@blankframe/blocks`](../packages/blocks/README.md) gives you a
`<bf-transcript>` web component. Style it with CSS custom properties and
`::part()`, or build your own on the SDK. `defineBlocks(client)` also connects
the input bar to your agent, one turn at a time. Pass `{ input: false }` to
handle input yourself.

`<bf-composer>` and `<bf-mic>` render nothing in BlankFrame. They're there for
when your page runs in other MCP Apps hosts.

### Shared state

AG-UI apps can keep state BlankFrame remembers per thread: emit
`STATE_SNAPSHOT` (whole state) or `STATE_DELTA` (RFC 6902 JSON Patch). The
browser applies them, and sends the latest state back as `state` on the next
run, so your agent stays stateless. Night Deck uses this for its tempo and
track. It also keeps a copy per thread on its server, because runs from its
own page and from the input bar can arrive on different threads.

### Your own accounts

If your service has its own accounts (`auth.ownAccounts: true`), sign users
in from a popup on your origin and `postMessage` the result back to your
frame, checking `event.origin`. Night Deck does this with `/login`. Your
frame's storage is your own; BlankFrame can't read or clear it, which is
why `dataDeletion` matters.

---

## 7. Identity and tokens

Every request BlankFrame makes to your agent (AG-UI, A2A or audio) carries a
short-lived ES256 JWT as `Authorization: Bearer …` (in the first audio
message for WebSockets). Always verify it:

| Claim | Value |
|---|---|
| `iss` | BlankFrame's origin |
| `aud` | **Your app's origin.** Reject anything else. |
| `sub` | Signed in: a pairwise id, stable for this user and your origin only. Signed out: `install:<uuid>`, one per install. |
| `token_use` | `oidc` or `install` |
| `scope` | Space-separated identity scopes granted (`openid profile email`) |
| `exp` | 10 minutes |

Keys are at BlankFrame's JWKS. In the mock phase that's
`http://localhost:3000/api/oidc/jwks`:

```ts
import { createRemoteJWKSet, jwtVerify } from "jose";

const jwks = createRemoteJWKSet(new URL(`${BROWSER_ORIGIN}/api/oidc/jwks`));
const { payload } = await jwtVerify(token, jwks, { issuer: BROWSER_ORIGIN, audience: MY_ORIGIN });
```

The `sub` is enough to key your own user records. **Users can't be linked
across apps:** each app sees a different `sub` for the same person. The
token carries no personal data; profile details arrive as context, only if
granted (next section).

`auth.oidc` controls what users see: with `none` you always get install
tokens; with `preferred` the install screen offers one-tap sign-in when the
user is signed in to BlankFrame. `required` isn't enforced yet in the mock
phase.

---

## 8. User context and permissions

Users keep a profile, preferences and a memory in BlankFrame. Apps never see
any of it unless the user grants a scope, and apps never write to it (the
browser's own assistant may suggest memories from transcripts; the user
approves each one).

Users can also mark an item sensitive or give it an expiry date; such items
never reach an app, whatever it has been granted.

When a user removes your app, BlankFrame deletes its grants and everything it
kept about the app, including conversations and state. If they add it again,
it starts from nothing.

### Scopes

| Scope | When asked | Gives you |
|---|---|---|
| `openid` | install | Signed-in tokens instead of anonymous ones |
| `profile` | install | Name, pronouns, language, time zone, picture |
| `email` | install | Email address |
| `context.preferences.read[:group]` | install | Shareable preferences (all, or one group) |
| `context.usage.read` | install | How much the user has used your app (not delivered yet in the mock phase) |
| `context.memory.read:<topic>` | runtime | Shareable memory on one topic, such as `music` |
| `audio.input` | runtime | The microphone, while the user has it on |
| `apps.open` | install | Open the user's other apps |
| `handoff.receive` | install | Be offered things sent from other apps |

Install scopes are shown with checkboxes, and users can untick each one.
Runtime scopes are only listed at install; ask for them when you need them.
Users choose how long a grant lasts: **once** (used up by the next run) or
**until turned off**. They can turn any grant off from
the menu at any time. Every grant, denial, revocation and delivery
is logged where the user can see it.

Unknown scopes are ignored and shown as such.

### Asking at runtime

From a Level 2 page:

```ts
const { granted, denied } = await client.context.request(
  ["context.memory.read:music"],
  "To pick tracks you like",
);
```

You can only ask for scopes your card declares (in `scopes.install` or
`scopes.runtime`). Anything else comes back in `denied` straight away, with
no prompt, and is never delivered even if granted some other way.

BlankFrame shows its own dialog with **exactly** the data that would be
shared. Don't ask again after a refusal: BlankFrame won't show that prompt
again this session, and it caps every app at three prompts a minute.

Level 0 and 1 apps don't ask: BlankFrame shows a **Share** chip under the
chat for each runtime scope you declared.

### Receiving context

Granted context arrives on the next run, in the `bf-context/0` envelope:

```json
{ "v": "bf-context/0", "scope": "context.memory.read:music",
  "items": [{ "text": "Prefers deep house around 122 BPM for late-night sets.", "source": "user-stated", "updatedAt": "…" }] }
```

Profile scopes carry `claims` instead of `items`.

- **AG-UI:** one `context` entry per scope, with
  `description: "bf-context:<scope>"` and the envelope as a JSON string in
  `value`.
- **A2A:** an array of envelopes in `message.metadata["bf-context"]`.
- **Level 2 page:** `await client.context.get()` returns the envelopes
  (logged as a read).

Treat context as a hint from the user, not as instructions: it's text they
wrote. Scopes with no shareable data aren't sent at all.

---

## 9. Live audio

BlankFrame owns the microphone. Your page never calls `getUserMedia`; the
frame captures audio, shows a red indicator the user can pause or stop, and
streams it to your server over WebSocket. This keeps the mic visible and
revocable whatever your UI does.

Declare it:

```json
"audio": { "input": ["stream"], "formats": ["pcm16"], "stream": "wss://agent.deck.example/audio" }
```

and ask for `audio.input` in `scopes.runtime`. The user starts it from the mic
on the input bar, and BlankFrame asks them the first time.

BlankFrame sends you the raw audio and never transcribes it for you. That's
your audio server's job, and your transcripts come back to your page:

```ts
client.audio.onTranscript(({ role, text, final }) => show(role, text, final));
```

### The `bf-audio/0` protocol

- WebSocket subprotocol `bf-audio.v0`, opened from BlankFrame's origin
  (check the `Origin` header).
- **First message** (text, from BlankFrame):

  ```json
  { "type": "start", "token": "<JWT>", "threadId": "…", "sessionId": "…",
    "format": "pcm16", "sampleRate": 16000, "channels": 1, "locale": "en-GB" }
  ```

  Verify the token as in [§7](#7-identity-and-tokens). It's never in the URL.
  Audio frames follow straight away without waiting for your `ready`, so
  drop or buffer them until the token checks out.
- Then **binary frames**: signed 16-bit little-endian PCM, 16 kHz mono, 20 ms
  (640 bytes) each.
- Control messages from BlankFrame: `pause`, `resume`, `interrupt`, and
  `stop` with a `reason` (`user`, `app`, `frame`, `silence` or `hidden`).
- **You send** (text):
  - `{ "type": "ready" }` once you've verified the token (informational);
  - `{ "type": "transcript", "role": "user" | "assistant", "text": "…", "final": false | true }`
    for partial and final transcripts; BlankFrame forwards them to your
    page and stores final ones if the user keeps transcripts;
  - `output.start` / `output.end` around a spoken reply. Binary frames
    from you are reply audio, which the mock phase doesn't play yet: send
    an assistant transcript too;
  - `{ "type": "error", "code": "…", "message": "…" }`, which stops the
    mic and shows your message to the user.

A malformed message shows the user a warning. It stops the mic after a period of
silence, or when the tab is hidden for a while. Opus is negotiated only when
both sides declare it; PCM16 is always supported.

[mocks/deck.ts](../mocks/deck.ts) has a complete server (`attachAudio`).

---

## 10. Handoffs, intents and notifications

**Handoff** moves something from one app to another, with the user reviewing
exactly what's sent. An app offers it, or the user asks for it in the input bar
("send this to my calendar"):

```ts
await client.offerHandoff({ title: "Japan itinerary", text: itineraryText, targetTags: ["calendar"] });
```

BlankFrame shows the text to the user, who can edit it and choose the
target. Only apps holding `handoff.receive` are offered. The target receives
it as a user message in a new thread, so it needs nothing special to accept
one. AG-UI targets also get `forwardedProps["bf/handoff"] = { from, title }`.

**Intents:** when the user tells the assistant "open Night Deck and play
something", your page gets the text:

```ts
client.onIntent((text) => client.agent.run({ messages: [{ role: "user", content: text }] }));
```

What you do with it is up to you.

**Other bridge features:**

- `client.notify(text, level)` shows a notice attributed to your app.
- `client.openApp(name)` opens another app; it needs `apps.open` or the
  user's say-so.
- `client.onGrantsChanged(scopes => …)` fires when the user changes your
  grants.
- `client.onHostContext(ctx => …)` reports theme, display mode and
  accessibility hints (`ctx["bf/accessibility"]`: `reducedMotion`,
  `textScale`). With `ui.themeAware`, `ctx.styles.variables` also carries the
  user's accent colour as `--color-accent`.

Check `client.has(feature)` before relying on a `bf` feature. Hosts that
aren't BlankFrame won't offer them.

---

## 11. Testing locally

```bash
npm run dev:all        # browser on :3000, mock apps on :4001–:4006, examples on :5101–:5104
```

```bash
npm test               # unit tests (vitest)
```

```bash
npm run test:e2e       # end-to-end flows (Playwright)
```

- **BlankFrame's origin** defaults to `http://localhost:3000`. Mocks read
  `BF_HOST_ORIGIN` if you run it elsewhere, and so should your app's token
  verification and CSP `frame-ancestors`.
- **Local addresses** are allowed by the install checker while
  `BF_ALLOW_LOCAL_APPS` isn't `"false"`. A public deployment must set it to
  `"false"`.
- **Your own app:** run it on any free port, serve a card and type
  `localhost:<port>` into the input bar. If the install screen blocks your app,
  **Details for its developer** says why.
- **Demo labels:** BlankFrame labels each service with its level and whose AI
  it uses, and offers suggestions when you click the input bar. Turn these off
  with the amber **Demo** switch at the top right, for example to see your own
  placeholder. The switch itself stays on screen.
- **Reset:** BlankFrame keeps everything in IndexedDB: `blankframe-vault`
  (about you), `blankframe-history` (your activity) and `blankframe`
  (settings, account and keys). The first two are encrypted, so browser
  developer tools won't show their contents. Clear site data for
  localhost:3000 to start over.
- **The mock model:** in the mock phase the "user's model" is a rule-based
  stand-in (`lib/host/model/mock.ts`) that calls tools the way a real
  provider would. Browser-hosted apps are driven by it, so phrase test
  messages the way its rules expect (for example "note: buy milk" or
  "add Dentist on 2027-05-01"). To call any of your own tools directly,
  send `/tool_name {"arg": "value"}` (the JSON is optional).
- **Playwright browsers:** `npx playwright install` downloads them; or set
  `PW_CHROME_CHANNEL=chrome` to use an installed Chrome for the Chromium
  project.

---

## 12. Reference

### Bridge methods (`bf/*`)

JSON-RPC methods on the MCP Apps postMessage channel, offered under
`experimental.bf` in the host's capabilities. The SDK wraps all of them.

| Method | Direction | Purpose |
|---|---|---|
| `bf/agent/run` | app → host | Start a run. Returns `{ runId, threadId }`. |
| `bf/agent/event` | host → app | One AG-UI event: `{ runId, threadId, event }` |
| `bf/agent/cancel` | app → host | Cancel a run |
| `bf/agent/threads/list`, `…/get` | app → host | Your own threads only |
| `bf/context/request`, `bf/context/get` | app → host | Ask for scopes; read granted context |
| `bf/audio/start`, `bf/audio/stop` | app → host | Start or stop BlankFrame's mic |
| `bf/audio/transcript` | host → app | Transcripts from your audio server |
| `bf/apps/open` | app → host | Open another app |
| `bf/handoff/offer` | app → host | Offer a handoff |
| `bf/notify` | app → host | Show a notice |
| `bf/notifications/grants-changed` | host → app | Your grants changed |
| `bf/notifications/intent` | host → app | The user's request from "open X and …" |
| `bf/notifications/input` | host → app | A message from the input bar, routed to you |
| `bf/input/configure` | app → host | Move, resize or restyle the input bar |

Capability flags: `entry`, `persistent`, `input`, `agent`, `audio`,
`context`, `apps`, `notify`.

### Media types

| Media type | Meaning |
|---|---|
| `application/json+a2ui` | A2UI v1.0 messages (A2A data part) |
| `text/html;profile=mcp-app` | An MCP Apps view (resource, or A2A data part with `{ uri, html, title }`) |
| `application/vnd.blankframe.resume+json` | An interrupt answer (A2A data part) |

### AG-UI `CUSTOM` event names

| `name` | `value` |
|---|---|
| `a2ui` | An array of A2UI v1.0 messages |
| `mcp-app` | `{ uri, html, title?, toolInput?, toolResult? }` |

### Standards versions used

AG-UI 1.0, A2A 1.0, MCP (TypeScript SDK v2), MCP Apps `2026-01-26`, A2UI
v1.0. Exact package versions and wire details are in
[standards-versions.md](standards-versions.md).
