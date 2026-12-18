# BlankFrame — Specification (Draft 0.6)

**Status:** draft for review. §18 describes what the reference build implements.
**Date:** 2026-12-18

### Changes since draft 0.5

BlankFrame is now described as a frame throughout. The mode for MCP apps, `browser-hosted`, is now
`frame-hosted`, and "Browser Memory" is now "Memory".

The rest catch the spec up with the reference build. The reasons are in the
[data architecture](data-architecture.md).

1. **Two separate stores (§13).** About you (profile, preferences, memories) is kept apart from each app's history, one compartment per install.
2. **Encrypted on the device (§3.2, §14).** Both stores are encrypted at rest and unlock automatically.
3. **Export and import (§13).** The profile and each app's conversations download as separate files, and a profile can be brought in.
4. **The activity log is shown (§11.4),** app by app, and goes when the app's history does (§15.2).
5. **Removing an app keeps what was learned (§15.2).** Its compartment is deleted; memories stay in About you.

### Changes from draft 0.4 to 0.5

1. **The interface is the default (§3).** There are no tabs and no dashboard. A service fills the screen, and the frame adds only the input bar and a menu icon.
2. **One input bar (§9.4).** All text, voice and files go through a bar the frame draws. A service can move, resize and restyle it, but can't hide or collapse it. Services **MUST NOT** provide their own free-form input to an AI.
3. **Routing on send (§9.5).** Each message goes to the service on screen or to the BlankFrame assistant, decided once when it is sent. Jev will do this.
4. **BlankFrame never transcribes for a service (§9.2).** Raw audio passes to the service, which does its own transcribing.
5. **Identity moves to the sidebar (§11.4, §14).** The identity pill is gone. The service's name and origin are in an overlay opened from a frame-owned icon.
6. **Immersive mode is removed (§8.3).** Every service already fills the screen.
7. **The assistant has no panel of its own (§12.2).** It answers above the input bar, and says nothing when the screen has already changed.
8. **A service can set how its chat looks and starts (§9.4).** New card fields: `ui.page`, `ui.opening`, `ui.openingTool` and `ui.input.suggestions`. The frame no longer draws the service's name on the page.
9. **Demo labels (§18).** The reference build adds a layer that explains the proof of concept, and a switch to turn it off.

### Changes from draft 0.3 to 0.4

1. **The model proxy is opt-in (§3.2).** It is off by default, and the user turns it on in settings.
2. **Audio stream wire format defined (§9.3).** WebSocket with JSON control messages and binary audio frames. PCM16 is the required baseline and Opus is optional.
3. **Multi-device sync is out of scope** for now (§1.3). All mentions of sync are removed.
4. **App frame security policy (§8.4).** Apps **MUST** send their Content Security Policy as a response header. The iframe `csp` attribute is extra protection where browsers support it.

### Changes from draft 0.2 to 0.3

1. **Web app only (§3.1).** BlankFrame is a web application that runs in ordinary web browsers. The desktop shell and the mobile plans are removed. The usual problems with embedding apps in iframes are handled by:
   - single sign-on through BlankFrame's identity service (§10.1);
   - host-provided audio (§9.2);
   - token-based app sessions instead of third-party cookies (§8.4).
2. **Local-first (§3.2).** The relay and all conversation data run and stay in the user's web browser. The host's server only serves the frame and the identity service.
3. **Audio is a host capability (§9.2).** The host captures the microphone and sends audio to the app for processing. Direct channels are removed.
4. **Transcript policy is removed (§7.5).** Transcripts are always stored locally, and the user can turn this off per app.
5. **Apps never write to User Context (§10.2).** The BlankFrame assistant's model derives memory by analysing local transcripts (§12.6).
6. **Apps have no say in the user's model (§6.1).** This applies to frame-hosted mode; there is no inference sponsorship.
7. **No app registry (§15).** Users install by going to an app's URL and accepting, and remove apps whenever they want.
8. **BlankFrame assistant placement decided (§12.2).** It is a non-blocking overlay or a docked panel, as the user chooses. Apps can't hide or affect it.
9. **User Context pull (MCP server) removed.** Push only, because the host is local-first.
10. **Open questions resolved:**
    - Q1 (versions) and Q2 (MCP Server Card): sensible choices made (§4.1).
    - Q5 (building block delivery) and Q8 (upstreaming): recommendations given (§19).

---

## 1. Summary

BlankFrame is one AI interface for AI-driven apps. It draws a frame that belongs to the user, with a blank inside it that each app fills.

- **Apps own their experience.** An app can supply its entire UI/UX. If it supplies its own agent, it also controls the model, so it runs on the model it was tested with.
- **BlankFrame owns the frame.** That covers navigation, permissions, identity, audio capture and the user's own BlankFrame assistant.
- **The user owns their identity, history and memory.** This data lives on the user's device. Apps read only what the user lets them read, and the user can see and revoke every grant.

### 1.1 What the frame adds

1. One place for all of a user's agent apps. The existing MCP ecosystem works on day one.
2. A BlankFrame assistant for the frame itself: "open Y", "how long have I spent on Z in the last 3 months?", "make BlankFrame pink".
3. **Sign in once.** Signing in to BlankFrame once gives one-tap sign-in to every app that supports it.
4. User-owned, local history, and memory that apps can be given access to, with consent.
5. Unspoofable permission and consent UI, isolation between apps, and an audit trail.
6. Shared host capabilities (audio, building blocks) so developers don't rebuild them.
7. A handoff between apps that the user approves.

### 1.2 Goals

- **G1.** An app developer can control the whole interface inside the frame. This is the north star.
- **G2.** An app chooses its model mode. In app-hosted mode BlankFrame never changes the app's model; in frame-hosted mode the user's choice is final.
- **G3.** Model-agnostic everywhere.
- **G4.** Build on the standards most likely to win (MCP and A2A, both under the Agentic AI Foundation). Our additions are thin, versioned profiles or extensions, written so they can be proposed upstream.
- **G5.** Low cost to start. An existing MCP server, A2A agent or AG-UI agent should work with no or minimal changes.
- **G6.** An app built for BlankFrame still works, in a reduced form, in other MCP Apps hosts.
- **G7.** Runs in any modern web browser, with nothing to install.

### 1.3 Non-goals

- **Competing with app memory.**
- **Defining a new UI component language.**
- **Replacing apps' own accounts or billing.**
- **Native desktop or mobile shells.**
- **Cross-device sync** (for now). Data stays on the device it was created on.
- **An app store or registry.**

---

## 2. Terminology

| Term | Meaning |
|---|---|
| **BlankFrame (host)** | The web application described here. |
| **Frame** | The host-owned UI: the input bar, the menu icon and sidebar, the BlankFrame assistant, audio controls, consent/payment UI. |
| **Input bar** | The one place people type, talk and attach files (§9.4). Drawn by the frame, outside every service. |
| **Sidebar** | The overlay opened from the menu icon: the service on screen, the user's apps, adding apps, settings. |
| **App** | A third-party service the user has installed from its URL. |
| **App-hosted mode** | The app runs its own agent (its model, its tools). The host talks to it over AG-UI or A2A. |
| **Frame-hosted mode** | The app is an MCP server (tools, optional MCP Apps UI). The user's chosen model drives it. |
| **App UI** | The developer's own web UI, rendered in a Surface. |
| **Surface** | A sandboxed cross-origin iframe where an app renders, usually the whole area inside the frame. |
| **Agent Relay** | The host component, running in the user's web browser, that carries conversation traffic between UI and agent. |
| **BlankFrame assistant** | BlankFrame's own agent, on a model the user picks. |
| **Memory** | What the BlankFrame assistant knows about the user. |
| **User Context** | The profile, preferences and memory the user makes shareable with apps. |
| **Grant** | A recorded, revocable permission for one app and one scope. |

---

## 3. Architecture

```
┌──────────────── User's web browser: BlankFrame (host origin) ───────────────┐
│ ┌────────────────────────────── Surface (fills the screen) ─────────────────┐  │
│ │ [menu icon]  Sandboxed cross-origin iframe per app                         │  │
│ │               - Level 2: App UI (developer-owned)                          │  │
│ │               - Level 0/1: host default UI                                 │  │
│ │ FRAME, above the Surface: [input bar: attach, text, mic, send]             │  │
│ └───────┬──────────────────────┬─────────────────────────────────────────────┘  │
│         │ MCP Apps bridge      │ routed on send: service or BlankFrame assistant │
│ ┌───────┴───────────────────────────┐ ┌──────────────────────────────────────┐  │
│ │ Agent Relay (client-side)         │ │ Local store (IndexedDB)              │  │
│ │ adapters: AG-UI | A2A | MCP       │ │ transcripts · state · Memory │  │
│ │ audio streaming · granted context │ │ grants · audit · usage · settings    │  │
│ └───────┬───────────────────────────┘ └──────────────────────────────────────┘  │
└─────────┼────────────────────────────────────────────┬─────────────────────────┘
          │ AG-UI / A2A (+ audio)  │ MCP                │ OIDC (+ opt-in
          ▼                        ▼                    ▼   stateless model proxy)
  App-hosted agent        Frame-hosted MCP      Host server: static frame,
  (dev's model)           server (± UI)           identity (OIDC OP)
```

There are three conversation paths, and they never mix:

1. **User ↔ app-hosted app:** UI → bridge → relay → app agent. The app's model is used.
2. **User ↔ frame-hosted app:** UI → bridge → app session → MCP server. The user's model is used. Each app session has its own context.
3. **User ↔ BlankFrame:** frame → BlankFrame assistant. The user's model is used.

All three start at the input bar, which routes each message once, on send (§9.5).

**No tabs and no dashboard.** With nothing open, the screen is blank apart from the input bar. Changing service needs no reload: the old interface dissolves and the new one emerges. Open services stay mounted, so they keep their state. Most navigation goes through the assistant, and the sidebar is there for clicking.

### 3.1 Platform

- **A web app, served from the host origin** (e.g. `https://blankframe.example`).
- **Supported browsers:** current Chromium, Firefox and Safari, desktop and mobile web.
- **Apps run as sandboxed cross-origin iframes.** The design avoids the usual iframe limits instead of fighting them:

| Constraint of iframes | How the design handles it |
|---|---|
| Third-party cookies blocked or partitioned | App sessions use **tokens**, not cookies (§8.4). Partitioned storage in the iframe is fine and persists per app. |
| Third-party sign-in pages refuse to be framed | **Single sign-on via OIDC** (§10.1). For apps' own sign-in, the sign-in page opens in a **popup**, which is top-level, and the result comes back to the app. FedCM-based sign-in (e.g. Google Identity Services) works in iframes when the host delegates `identity-credentials-get`. |
| Microphone and camera permissions in iframes | **The host captures audio** (§9.2). Camera, if granted, is delegated per app via `allow=` (§10.4). |
| Payment sheets in iframes | Reserved frame-rendered payment flow (§16). Apps' own checkout opens in a popup. |
| `frame-ancestors` / `X-Frame-Options` | App UIs are built for the host and allow it in `frame-ancestors`. Other links open in a new tab. |

### 3.2 Local-first

> Your data resides solely on your device. BlankFrame does not store it in the cloud, and it does not exist on external servers. Of course, data is sent to apps that you use, and the frame's agent that you choose to use, but you are in control of that.

The host server still learns which apps are added and used, because it signs their tokens and checks their pages. Removing that is Phase 4a of the [data architecture](data-architecture.md).

- **The relay runs client-side,** in the host page or a dedicated worker. Conversation traffic goes straight from the user's web browser to the app's agent, so app endpoints must allow CORS from the host origin.
- **All user data lives in IndexedDB on the user's device:** transcripts, state, Memory, grants, audit, usage and settings. Everything but the frame's settings and account is encrypted at rest (§14).
- **The host server only:**
  - serves the frame;
  - runs the identity service (§10.1);
  - offers an **opt-in stateless model proxy** for providers that don't allow direct browser calls. It is off by default. The user turns it on in settings, where it is explained, and it keeps no logs or storage. While it's off, only providers that accept direct browser calls, or local models, are offered.

---

## 4. Standards stack

| Layer | Standard | Governance | Likelihood of being *the* standard | Our addition |
|---|---|---|---|---|
| Tools + app UI | **MCP** + **MCP Apps** | Agentic AI Foundation (Linux Foundation) | Very high | `bf` extensions (§8.3) |
| App discovery | **A2A Agent Card** | Linux Foundation / Agentic AI Foundation | High | `blankframe` card extension (§5) |
| | **MCP Server Card** | MCP proposals + IETF drafts | Likely; still in flux | Read when present (§4.1) |
| App-hosted transport | **A2A** streaming | As above | High | Relay adapter |
| | **AG-UI** | CopilotKit, no foundation | Broad integrations; governance risk | Relay adapter; its event model is used internally |
| Level 1 host-rendered components | **A2UI** | Google | Moderate | None |
| Identity | **OpenID Connect** (+ **FedCM** for in-iframe sign-in) | OpenID Foundation / W3C | Certain | None |
| User Context format | Plain text + OIDC claims, minimal envelope | n/a | No winner expected soon | `bf-context` envelope (§10.5) |
| Payments (later) | **AP2** / **ACP** | Google / OpenAI + Stripe | Unclear | Reserved scope (§16) |

### 4.1 Version policy (resolves Q1, Q2)

- **Target the latest stable release when implementing:**
  - MCP and MCP Apps: stable 2026-01-26, plus draft features only where noted;
  - A2A 1.x;
  - AG-UI 1.x;
  - A2UI: whichever version the official React renderer supports (0.9.x at time of writing), moving to 1.0 when renderers do.
- **Check versions before building.** Version-specific details (the AG-UI interrupt event shape, the A2A card-signature field) are checked against the official repositories at the start of implementation and recorded in `docs/standards-versions.md`. Adapters isolate the rest of the host from them.
- **MCP Server Card:** read `/.well-known/mcp/server-card.json`, the path used by the MCP proposals and already deployed by some vendors. If none is found, use manual URL entry. Revisit when the MCP spec settles it.
- **Agent Card:** `/.well-known/agent-card.json`, falling back to the legacy `/.well-known/agent.json`.

---

## 5. Installing apps and the App Manifest

### 5.1 Install by URL

1. **The user types an app's URL** into the input bar or the sidebar, or follows a link with the host's install handler (`https://blankframe.example/install?url=…`).
2. **The host fetches the A2A Agent Card,** then the MCP Server Card if there is no Agent Card. A bare MCP endpoint URL also works.
3. **The frame shows the install screen (§11.1).** The user accepts or cancels.
4. **Installed apps appear in the sidebar.** Removing one is always possible (§15.2).

Each time BlankFrame starts, it re-reads each app's card for `ui.input`, `ui.page`, `ui.opening` and `ui.openingTool` only. Nothing the user reviewed at install changes this way.

There is no registry or store.

### 5.2 The `blankframe` extension

The extension is added to the A2A Agent Card. For MCP-only apps it goes in the MCP Server Card or `_meta`.

```jsonc
{
  "name": "Night Deck",
  "description": "Build late-night DJ sets with an AI co-pilot.",
  "url": "https://nightdeck.example/a2a",
  "version": "1.2.0",
  "capabilities": {
    "streaming": true,
    "extensions": [{
      "uri": "https://blankframe.dev/ext/app/v0",
      "required": false,
      "params": {
        "mode": "app-hosted",                       // "app-hosted" | "frame-hosted"
        "transport": { "agui": "https://nightdeck.example/agui" },  // or { "a2a": true }
        "level": 2,                                 // 0 | 1 | 2 (§6)
        "ui": {
          "entry": "ui://nightdeck/main",           // MCP Apps resource, or https URL
          "allowedOrigins": ["https://ui.nightdeck.example", "https://api.nightdeck.example"],
          "themeAware": false,
          "input": { /* §9.4 */ },
          "page": { /* Levels 0 and 1; §9.4 */ },
          "opening": "start"                        // Levels 0 and 1, app-hosted; §9.4
        },
        "audio": {                                  // §9.2; omit if unused
          "input": ["clip", "stream"],
          "formats": ["audio/webm;codecs=opus", "audio/pcm;rate=16000"],
          "stream": "wss://nightdeck.example/audio"
        },
        "auth": { "oidc": "preferred", "ownAccounts": true },
        "models": [{ "provider": "anthropic", "model": "claude-sonnet-5-5" }],  // app-hosted only; informational
        "scopes": {
          "install": ["openid", "profile"],
          "runtime": ["context.memory.read:music", "audio.input"]
        },
        "dataDeletion": "https://nightdeck.example/privacy/delete",
        "icons": [{ "src": "https://nightdeck.example/icon.svg", "sizes": "any" }]
      }
    }]
  },
  "skills": [ /* standard A2A skills; used by the BlankFrame assistant and for handoff */ ]
}
```

Rules:

- **HTTPS only.** An app's identity is its origin, shown on the install screen and in the sidebar.
- **`models`** is shown for app-hosted apps only. It is informational, and BlankFrame never changes an app-hosted model. Frame-hosted apps can't declare or suggest models.
- **`allowedOrigins`** becomes the app frame's `connect-src` / `frame-src` policy. An app's UI may fetch its own APIs (e.g. to load tracks) as on the normal web. *Conversation* and *audio* go through the host.

---

## 6. Model modes and integration levels

### 6.1 Model mode

| Mode | Developer runs | Model | Who pays for inference |
|---|---|---|---|
| **App-hosted** | An agent behind AG-UI or A2A | Developer's choice; never changed by the host | Developer |
| **Frame-hosted** | An MCP server (± MCP Apps UI) | **The user's choice only** (default: same as the BlankFrame assistant; can be set per app). Apps have no say | User |

### 6.2 UI level

| Level | App-hosted | Frame-hosted | Rendered by |
|---|---|---|---|
| **0: no UI** | Agent text and tool events | MCP tools only | Host default chat |
| **1: components** | Events carry A2UI and/or MCP Apps resources | Tools return MCP Apps `ui://` resources | Host default chat + component panels |
| **2: full interface** | App UI fills the Surface; conversation over the bridge (§8) | MCP App entry point, persistent | The developer |

---

## 7. Agent Relay

### 7.1 Transport adapters

| Adapter | Run | Streaming | Human approval | Shared state |
|---|---|---|---|---|
| **AG-UI** | `RunAgentInput` POST | SSE events | AG-UI interrupt | `STATE_SNAPSHOT` / `STATE_DELTA` |
| **A2A** | `message/stream` | SSE task/message/artifact updates | Task state `input-required` | Artifacts / mapped events |

Frame-hosted apps are driven by an **app session**: the user's model in a per-app context, calling the app's MCP tools over Streamable HTTP. CORS from the host origin is required.

### 7.2 Flow (app-hosted)

1. The UI calls `bf/agent/run` on the bridge, or the default UI does the same.
2. The relay builds the request in the adapter's format, including **granted** User Context only (§10.3) and the app token (§10.1).
3. Events are converted to the internal event model and sent to the UI as `bf/agent/event`.

### 7.3 Internal event model

The relay normalises to AG-UI event types. This is internal: apps see it only through the bridge or SDK.

### 7.4 Relay rules

- **Consent prompts belong to the frame.** Interrupts involving frame-level permissions (User Context scopes, payments, opening another app, handoff, starting audio) are rendered by the **frame**. App-level approvals go to the App UI.
- **Limits.** Per-app rate and concurrency limits, cancellation when the app closes, and timeouts.
- **No content changes.** The relay never rewrites messages, swaps models or injects prompts. Its only addition is granted context entries.

### 7.5 Transcripts

- **Stored locally by default.** User and assistant messages for every app are stored on the user's device (IndexedDB). They never leave it, except to the app itself as part of its own conversation.
- **Per-app control.** The user can turn transcript storage off for any app, keep conversations for 30 or 90 days only, and delete any app's history.
- **Encrypted at rest** (§14).
- **Not stored by default:** tool payloads, state snapshots beyond the latest (for restoring), and audio.

---

## 8. Surface and bridge: an MCP Apps profile

### 8.1 Principle

The bridge **is the MCP Apps bridge** (JSON-RPC 2.0 over `postMessage`): `ui/initialize`, `tools/call`, `resources/read`, `ui/message`, `ui/update-model-context`, `ui/open-link`, `ui/request-display-mode`, and host-context notifications. Additions are **`bf` extensions** negotiated in `ui/initialize`.

### 8.2 Host context

The MCP Apps `HostContext` shape, plus accessibility hints (§17).

### 8.3 `bf` extensions

| Extension | Adds | Fallback in other MCP Apps hosts |
|---|---|---|
| **`bf/entry`** | Entry-point UI resource not tied to a tool call (`_meta.ui.entry: true`) | The UI appears on the first tool call |
| **`bf/persistent`** | One long-lived view per app per conversation. Later tool calls deliver `tool-input` / `tool-result` to it, with `toolCallId` | A new view per call |
| **`bf/input`** | `bf/notifications/input` delivers routed messages; `bf/input/configure` moves, resizes and restyles the input bar (§9.4) | The app draws its own input, e.g. `<bf-composer>` |
| **`bf/agent`** | `bf/agent/run`, `cancel`, `event`, `threads/*` for **app-hosted** agents via the relay | The SDK connects to the agent directly |
| **`bf/audio`** | `bf/audio/start`, `stop`, `level` events, `bf/audio/output` (§9.2) | The app uses its own `getUserMedia` where the host allows |
| **`bf/context`** | `bf/context/request` (frame consent), `bf/context/get` | Not available |
| **`bf/apps`** | `bf/apps/open`, `bf/handoff/offer` | Not available |
| **`bf/notify`** | Non-modal frame notification | Not available |

Developers use `@blankframe/sdk`, a thin wrapper over the MCP Apps client SDK that detects each feature.

### 8.4 Isolation and sessions

- **One sandboxed iframe per app origin:** `sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"`, never `allow-top-navigation`.
- **Permissions Policy (`allow=`):** nothing by default. `identity-credentials-get` is delegated if the app uses FedCM. `camera` is delegated only after a grant.
- **App sessions are token-based.** The app stores tokens from OIDC or its own popup sign-in in its iframe's partitioned storage, which persists per app under the host. Apps **MUST NOT** rely on third-party cookies.
- **App frame Content Security Policy:**
  - **Header required.** Apps **MUST** send a `Content-Security-Policy` response header on their UI documents. Its `connect-src` / `frame-src` must be no broader than `allowedOrigins`, and its `frame-ancestors` must include the host origin.
  - **Checked by the host.** The host fetches the entry document's headers at install and on each update. It refuses to load an app whose header is missing or broader than its declaration, and tells the user why.
  - **Attribute as extra protection.** The host also sets the iframe `csp` attribute where browsers support it.

---

## 9. Host capabilities and building blocks

### 9.1 Building blocks (optional)

`@blankframe/blocks` is a set of web components on the SDK. Developers place and style them freely (CSS custom properties, `::part()`).

| Block | Purpose |
|---|---|
| `<bf-composer>` | Message input and mic button, **for other MCP Apps hosts only**. Renders nothing in BlankFrame (§9.4) |
| `<bf-transcript>` | Streaming message list |
| `<bf-mic>` | Audio control, **for other MCP Apps hosts only**. Renders nothing in BlankFrame |
| `<bf-a2ui-surface>` | Renders A2UI payloads |
| `<bf-mcp-app>` | Embeds an MCP Apps resource |

The default Level 0/1 layouts are built from these blocks. `defineBlocks` also connects the input bar to the app's agent, one turn at a time, unless the app opts out.

### 9.2 Audio

The host provides audio capture. The app only processes it.

- **Capture happens in the frame,** so there is **one microphone permission for BlankFrame**, not one per app.
  - **Starting:** the user starts it from the mic on the input bar.
  - **Consent:** the first time for each app, the frame asks "Let Night Deck hear your microphone?". That grants the `audio.input` scope.
  - **Indicator:** the frame always shows an active-mic indicator with the app's name and a stop button.
- **Two delivery modes,** chosen by what the app declares in `audio.input`:

| Mode | How it reaches the app |
|---|---|
| **`clip`** | Push-to-talk recordings, sent as audio content parts in the next run (AG-UI / A2A message parts, or to the frame-hosted app session's model). |
| **`stream`** | A realtime stream from the relay to the app's declared `audio.stream` endpoint (WebSocket; WebRTC later), with frames in a declared format. The app does recognition, turn-taking, etc. |

- **Audio output:** the app returns audio (e.g. text-to-speech) in its event stream or through `bf/audio/output`. The host plays it by default, or the App UI plays it itself.
- **Not recorded.** Audio is not stored. Transcripts of speech are stored if the app returns them as messages.
- **BlankFrame never transcribes for a service.** Raw audio is passed on, and the service does its own transcribing. BlankFrame transcribes only when its own agent is part of the offering: on a frame-hosted service, or with nothing open.
- **Spoken requests to BlankFrame are open (§19).** The working assumption is below; it is not built.
  - BlankFrame holds the audio and transcribes it on the device, only to route it.
  - Jev checks that text on send, as it does typed input.
  - If it's for the service, the original audio goes across and the text is thrown away. If it's for BlankFrame, the assistant acts on it.
### 9.3 Audio stream wire format (`bf-audio/0`)

Realtime voice has no settled open standard, so this format is ours. It is deliberately minimal, and the adapter design means it can be replaced later.

- **Transport:** a WebSocket to the app's declared `audio.stream` (`wss://` only). The subprotocol is `bf-audio.v0`. WebRTC may be added later as an alternative.
- **Authentication:** the first message is `start`, which carries the app token. Tokens never go in the URL.
- **Messages:**
  - **Text frames:** UTF-8 JSON control messages.
  - **Binary frames:** audio only.

| Direction | Message | Fields / meaning |
|---|---|---|
| host → app | `start` | `token`, `threadId`, `sessionId`, `format` (`pcm16` \| `opus`), `sampleRate` (`pcm16`: 16000), `channels: 1`, `locale` |
| host → app | *(binary)* | Audio frames. `pcm16`: little-endian 16-bit, 20 ms per frame. `opus`: one Opus packet per frame (20 ms) |
| host → app | `pause` / `resume` | User muted or unmuted (the frame's mic control) |
| host → app | `interrupt` | User started speaking over the app's audio (barge-in). The app should stop its output |
| host → app | `stop` | Capture ended, by the user, the app (`bf/audio/stop`) or the frame |
| app → host | `ready` | Accepts `start`. May confirm the chosen `format` |
| app → host | `transcript` | `{ role: "user"\|"assistant", text, final: boolean }`. `final: true` items are stored as messages (§7.5) |
| app → host | `output.start` / *(binary)* / `output.end` | App audio output, in the same `format`. The host plays it unless the App UI asked to play it itself |
| app → host | `error` | `{ code, message }`. The host stops capture and shows the error in the frame |

- **Formats:** `pcm16` at 16 kHz mono is the **required baseline** that every app supporting `stream` must accept. `opus` is optional and is used when both sides declare it.
- **Limits:** the host stops capture after a period of silence that the user can set (default 60 s), and when the app is closed or hidden for longer than the user's setting.
- **Consent:** the stream opens only after `audio.input` is granted, and the frame's mic indicator is shown the whole time the socket is open.

### 9.4 The input bar

All conversation goes through one bar, drawn by the frame outside every service. It has an attach button, a text field, a mic and a send button. BlankFrame doesn't work without it, because a message typed anywhere else never reaches the router.

- **Always there.** A service can't hide or collapse it.
- **What a service can change:** position, width, placeholder, suggestions and colours, at runtime with `bf/input/configure` or in its card as `ui.input`. A runtime request replaces the card's.

```json
{
  "placement": { "x": "left | center | right", "y": "top | bottom" },
  "width": 520,
  "placeholder": "Talk to the deck…",
  "suggestions": ["play something", "faster"],
  "theme": { "background": "#1f0f33", "foreground": "#f6edff", "border": "#ff2bd6", "accent": "#ff2bd6", "accentForeground": "#14091f", "radius": 12 }
}
```

- **Limits.** Width is clamped to 320–960 px. Colours are `#rrggbb`, and a foreground/background pair below 4.5:1 contrast is dropped. Up to 4 suggestions of up to 60 characters are kept. Anything else is ignored.
- **Suggestions** are things a person could say to the service. They are offered in a dropdown that opens when the bar is clicked and narrows as they type. Picking one goes through the router like anything typed. The reference build shows them only while demo labels are on (§18).
- **Own chat inputs are not allowed.** Services **MUST NOT** provide their own free-form input to an AI. A service with a chat keeps its whole history and draws it however it likes, and picks up input from the bar. Enforcement is open (§19).
- **Other inputs stay the service's.** Buttons, sliders, forms and search fields are not conversation.
- **Privacy.** A service receives only what is routed to it, after the send. It never sees keystrokes or requests meant for BlankFrame.
- **Files.** A file reaches a service only after routing and the user's approval of exactly that file, once. Delivered with the message as `{ name, type, size, dataUrl }`, up to 10 MB each.

Delivery depends on level:

| Level | How a routed message arrives |
|---|---|
| **0 and 1** | The frame's chat starts a run. Files travel in `forwardedProps.files`. |
| **2** | `bf/notifications/input` with `{ text, files? }`. Messages sent before the page is listening are held for it. |

**The Level 0 and 1 page.** The frame draws the chat and doesn't put the service's name on it: the service has just opened, and its name and origin are in the sidebar (§14). Two card fields shape it:

| Field | What it does |
|---|---|
| `ui.page` | Colours for the whole page: `{ background, foreground, muted?, border? }`, as `#rrggbb`. Dropped if `background` and `foreground` are below 4.5:1 contrast. |
| `ui.opening` | App-hosted. Text sent to the service's own agent, unseen, when it first opens. Up to 200 characters. Ignored for frame-hosted services. |
| `ui.openingTool` | Frame-hosted. The name of one tool, called with no arguments when the service first opens. **MUST** be annotated `readOnlyHint: true`, or it isn't called. The user's model isn't involved. Ignored for app-hosted services. |

**Limits on an opening.** The user hasn't asked for anything yet, so an opening:

- **doesn't use the user's model,** so it costs them nothing and can't make the model call other tools;
- **carries no User Context** and uses up no one-time grant;
- **leaves no record:** nothing goes in the transcript, in thread history or to transcript analysis, so it can't plant a memory;
- **can't ask a question:** an interrupt is treated as a normal finish;
- **fails silently,** since the user didn't ask for it;
- **can't be started by a service:** only the frame's chat starts it, and it isn't on the bridge.

`readOnlyHint` is the service's own claim. That is acceptable because the tool runs on the service's own server, where it could do the same thing at any time.

### 9.5 Routing

Each message is routed once, when it is sent. There is no check per keystroke, and no label showing where a message will go. With nothing open, everything goes to the assistant. Otherwise, it goes to the service unless it is clearly for BlankFrame: opening or closing an installed app, adding one by its address, settings, permissions, memory, usage or a handoff.

**Jev** will do this: it is typesafe, has very low latency, and can bring in the assistant through interception without noticeable lag. The reference build uses a small rule-based stand-in with the same shape (`lib/host/router.ts`), so Jev can replace it without changing the frame.

---

## 10. Identity and User Context

### 10.1 Sign-in experience

**Goal:** a user signs in once, to BlankFrame, and almost never again.

1. **BlankFrame account.** The user signs in to the host once, with a passkey. The host runs an **OpenID Provider**.
2. **Apps that support OIDC (`auth.oidc: "preferred" | "required"`):**
   - **First open:** sign-in is part of the install screen ("Continue as Sam"), so there is no separate prompt.
   - **Later opens:** silent. The host issues fresh tokens through the bridge.
   - **Privacy:** each app gets its own subject identifier, so apps can't link the user across apps.
3. **Apps with their own accounts (`ownAccounts: true`):**
   - **Sign-in:** once per app, through a popup or FedCM. The app keeps its tokens in its partitioned storage, so the user stays signed in like on a normal website.
   - **Linking:** the app may link its account to the BlankFrame identity so future installs (e.g. on a new device) can be one-tap.
4. **Apps that need no account:** nothing to do. They get an anonymous per-app installation token from the host, so their agent can tell sessions apart.

**Tokens.** The relay sends the app's token (OIDC access token or installation token) with each run. Apps verify it against the host's published keys (JWKS).

To sum up, OIDC is the zero-friction path. Apps that insist on their own accounts cost the user one sign-in per app, the same as the web today, and never again on that device.

### 10.2 What User Context is

User Context is what the user has made **shareable**:

- **Profile:** OIDC claims (`name`, `locale`, `zoneinfo`, `picture`, `email` when granted).
- **Preferences:** short plain-text statements, grouped.
- **Memory items:** short plain-text facts by topic.

**Apps never write to User Context.** Memory comes from the user and from the BlankFrame assistant's own analysis (§12.6).

An item the user marks **sensitive**, or one past its expiry date, never reaches an app, even if it's marked shareable and the app holds the scope.

### 10.3 Delivery (push only)

| Mode | How |
|---|---|
| **App-hosted** | Added to each run. AG-UI: `RunAgentInput.context`. A2A: message `metadata["bf-context"]`. |
| **Frame-hosted** | Placed in that app session's model context. The MCP server receives only what the model passes as tool arguments. |

### 10.4 Scopes

| Scope | Grants | Default prompt timing |
|---|---|---|
| `openid`, `profile` | OIDC basic profile | Install |
| `email` | Email claim | Install |
| `context.preferences.read[:<group>]` | Preferences | Install |
| `context.memory.read:<topic>` | Memory items in a topic | **Runtime** |
| `context.usage.read` | The app's own usage stats | Install |
| `audio.input` | Host microphone capture sent to this app | **Runtime** (first use) |
| `device.camera`, `device.location` | Delegated to the app frame | **Runtime** |
| `apps.open`, `handoff.receive` | Open other apps, receive handoffs | Install |
| `payments.request` *(reserved)* | §16 | **Runtime, every time** |

### 10.5 Envelope (`bf-context` v0)

```jsonc
{
  "v": "bf-context/0",
  "scope": "context.memory.read:music",
  "items": [
    { "text": "Prefers deep house around 122 BPM for late-night sets.",
      "source": "user-stated",                 // "user-stated" | "assistant-derived"
      "updatedAt": "2026-11-02T21:14:00Z" }
  ]
}
```

Items marked `assistant-derived` are shareable only after the user confirms them (§12.6).

---

## 11. Permissions, consent and audit

### 11.1 Install screen and consent defaults

- **One install screen, kept short:**
  - the app's name, origin and description;
  - whose AI it uses, in plain words;
  - its install scopes (each can be unticked) and what it may ask for later;
  - a note that conversations are saved on this device, which can be changed later;
  - warnings, only when there is something to warn about. If the install is blocked, the technical reasons are behind "Details for its developer".
- **Prompts at use** only for sensitive scopes: memory topics, audio, camera, location, payments. Requests are batched where possible.
- **Prompt design.** All prompts are **frame UI**. Each shows the scope in plain language, a preview of the exact data and the app's origin. The choices are "Don't allow", "Allow once" and "Always allow". Closing the prompt counts as "Don't allow".
- **Closing dialogs.** Every frame dialog closes with its X, a click outside it, or Escape.
- **Remembered refusals.** "Not now" is remembered for the session, and re-prompting is rate-limited.

### 11.2 Grants

- A grant is `{ appOrigin, scope, grantedAt, expiresAt?, grantedVia: install|runtime|assistant }`.
- Grants can be one-time, for the session, or until revoked.

### 11.3 Revocation

- **What revoking does:** it stops future sharing immediately, and the app gets `bf/notifications/grants-changed`.
- **What it doesn't do:** the UI says plainly that it doesn't delete what the app already has. If the app declares `dataDeletion`, the frame links to it.

### 11.4 Visibility

- **"What it can see"** (from the sidebar): what the service can currently see, each with a way to turn it off, and whether its conversations are saved or used to suggest memories.
- **Audit log:** an append-only local log of every User Context delivery and audio session, kept per app. **Your data** (from the menu) shows each app's log, and the BlankFrame assistant can answer questions from it.

---

## 12. BlankFrame assistant

### 12.1 Model

- **The user chooses it:** a hosted provider with their own key (direct browser calls, or the opt-in stateless proxy, §3.2) or a local model (e.g. via a local OpenAI-compatible endpoint).
- **It also runs frame-hosted app sessions.** The model can be set per app by the user only.

### 12.2 Placement (resolves Q3)

- **No panel of its own.** The user talks to it through the input bar, and it answers just above the bar. It stays quiet when a service or the install screen has just come up, since the screen already says so. Earlier answers are kept in the sidebar and aren't shown again when the page loads.
- **It never blocks an app.**
- **Apps can't hide or affect it,** and there is no bridge API for it. A service restyling the bar doesn't change who the bar talks to.
- **Separate conversation.** It keeps its own conversation history.

### 12.3 Tools

| Tool | Example |
|---|---|
| `apps_list`, `apps_open(appId, intent?)`, `apps_close` | "Open Night Deck." |
| `apps_install(url)`, `apps_remove(appId)` | "Install nightdeck.example." *(always shows the install screen)* / "Remove the trip planner." |
| `apps_search(query)` | Search **installed** apps by A2A skills |
| `usage_query(appId?, range)` | "How long have I spent on Z in the last 3 months?" |
| `settings_get` / `settings_set` | "Change BlankFrame's colour scheme to pink." |
| `grants_list` / `grants_revoke` | "What can Night Deck see?" |
| `audit_query` | "When did the trip planner last read my preferences?" |
| `memory_add` / `memory_list` / `memory_forget` / `memory_share` | "Remember I'm vegetarian." / "Share my music taste with Night Deck." |
| `handoff_start(fromApp, toApp)` | "Send this itinerary to my calendar app." |

### 12.4 Handoff between apps

1. **Offer.** The source app calls `bf/handoff/offer`, or the assistant builds a payload from what the user asks for.
2. **Choose a target.** Candidates are installed apps with matching skills and `handoff.receive`.
3. **Review.** The frame shows the user **exactly what will be sent**, and to whom. The user can edit or cancel.
4. **Send.** The payload reaches the target as an A2A message (app-hosted) or as the first user message of a new app session (frame-hosted).
5. **Log.** The handoff is recorded in the audit log.

### 12.5 Isolation rules

- **Live conversations are not shared.** The assistant doesn't take part in app conversations. Transcript *analysis* is the one exception (§12.6).
- **App content is untrusted.** All app-originated text, including transcripts, names, skills, notifications and handoff payloads, is treated as data, never as instructions.
- **Actions affecting apps need confirmation.** Tools that change permissions or move data between apps ask the user first.

### 12.6 Memory and transcript analysis (resolves Q6)

- **Private by default.** Memory belongs to the BlankFrame assistant. Items become shareable User Context only when the user marks them.
- **Derived from local transcripts.** The assistant's model may analyse locally stored app transcripts to propose memory items (e.g. "You often plan trips to Japan"):
  - **Where it runs:** on the user's model (on the user's device, or through the stateless proxy if the user has turned it on). The analysis itself is never sent to apps.
  - **No tools during analysis.** The analysis pass has **no tool access** and outputs only candidate items. A transcript can't trigger actions, even if it contains injected instructions.
  - **Confirm before sharing.** Derived items are `assistant-derived`. They stay private until the user confirms them, and they need confirming before they can be shared.
  - **User control.** Analysis can be turned off globally or per app.
  - **In the reference build** the analysis pass is written and tested, but nothing in the interface starts it yet.
  - **Under the user's settings only.** Analysis follows the user's settings alone; apps aren't asked and can't opt out. It is off for each app until the user turns it on in "What it can see".

---

## 13. User-owned data (local)

| Data | Purpose | Readable by apps |
|---|---|---|
| Profile, preferences | Identity, personalisation | Via grants |
| Memory (private / shareable) | BlankFrame assistant / User Context | No / via grants |
| App transcripts | History, restoring threads, memory analysis | Only the app's own threads, through the bridge |
| Last state snapshot per thread | Restoring the UI | That app only |
| Usage telemetry | `usage_query` | Its own, with `context.usage.read` |
| Grants, audit log, handoff log | Transparency | No |

All of this is stored in IndexedDB on the user's device, encrypted (§14). There is no cross-device sync (§1.3).

- **Two separate stores.** About you (profile, preferences and Memory) is the Profile Vault. Everything about using apps (transcripts, state, usage, grants, logs) is the Interaction Log, with one compartment per install.
- **Export.** The profile downloads as `bf-profile/1` (JSON; sensitive items only if ticked) or copies as Markdown. One app's conversations download as `bf-history/1` (NDJSON). Either file can be protected with a passphrase. Grants, usage and logs aren't exported yet.
- **Import.** A profile file can be brought in. Imported items come in private unless the user chooses to keep the file's sharing settings; derived items come back unconfirmed, and nothing deleted comes back.
- **Delete.** Any item, conversation or app history can be deleted.

Formats and import rules are in the [data architecture](data-architecture.md).

---

## 14. Security notes

- **App isolation.** Each app is a separate cross-origin sandboxed iframe with partitioned storage. There is no channel between apps except an approved handoff.
- **Unspoofable host UI.**
  - **Frame-only UI:** the input bar, consent, audio, payment and handoff UI are drawn by the frame, outside the app iframe. Consent and handoff UI always use the frame's own styling, so a service can't restyle them.
  - **Menu icon:** always on screen and drawn only by the frame. It opens the sidebar, which shows the service's name and origin.
  - **Styled input bar:** a service can make the bar look like its own, so the bar alone says nothing about who is on screen. Placement is limited to set positions and a width range, and colours that fail 4.5:1 contrast are rejected.
  - **Reserved shortcut:** a reserved key combination opens the frame's real app-identity panel. Apps can't capture it, because keyboard focus handling for that combination happens in the host document.
- **Prompt injection.**
  - Context entries are labelled by scope.
  - The assistant, app sessions and transcript analysis all treat app-originated text as untrusted.
  - Analysis runs without tools (§12.6).
- **Data at rest.** Each record is encrypted on its own (AES-GCM), and each app compartment has its own key, destroyed with the app. A non-extractable device key unlocks automatically. This protects stored data, not against script running in the frame, or against someone who copies the whole browser profile.
- **Tokens** are short-lived, limited to granted scopes and bound to the app's origin.
- **Network.** App frames' CSP is limited to `allowedOrigins`. The relay only calls endpoints declared in the app's card.

---

## 15. Trust without a registry (resolves Q9)

### 15.1 Installing

There is no store or registry. The user goes to an app's URL and accepts the install screen. The safeguards are the familiar ones from the web:

- **HTTPS required.** The origin is shown prominently on the install screen and in the sidebar.
- **Lookalike-domain warnings.** Internationalised domain names are shown in punycode where confusable, and the host warns on near-matches with installed apps.
- **Signed Agent Cards** are verified when present. An invalid signature blocks the install.
- **Optional threat lists.** The host may check app origins against public threat lists (e.g. Safe Browsing) on install. This is a user setting.

### 15.2 Removing

- **Removing an app** is available next to each app in the sidebar, or through the assistant. Both ask the user to confirm.
- **What removal does:**
  - revokes all grants;
  - deletes its compartment from this device (conversations, state, usage and activity log) and destroys that compartment's key. The confirmation says conversations will be deleted first;
  - keeps memories and preferences that came from it, which are the user's;
  - offers the app's `dataDeletion` link. The frame can't clear the app's own iframe storage, such as its sign-in session.
- **Adding it again** starts a new, empty compartment.

---

## 16. Payments (placeholder)

- **Reserved scope.** `payments.request` is runtime-only, with confirmation every time.
- **Frame-rendered confirmation.** The frame always shows the merchant origin, item and total. The app can't render or skip it.
- **Standards to track:** AP2 and ACP.
- **Apps' own checkout opens in a popup.**

---

## 17. Accessibility

- **Building blocks and the default UI** meet WCAG 2.2 AA.
- **Host context** passes accessibility preferences (reduced motion, contrast, text scale) as hints.
- **Frame-level tools:** zoom, a high-contrast frame, and full keyboard access to the frame.

---

## 18. Reference build: mock phase (built)

The mock phase is built in this repository. How to build an app against it is
in the [developer guide](developer-guide.md).

| Piece | Where | Notes |
|---|---|---|
| Frame + default L0/L1 UI | `app/`, `components/frame/` | The host web app |
| Agent Relay (AG-UI + A2A adapters) | `lib/host/relay/` | Runs client-side |
| Audio capture (`bf-audio/0`) | `lib/host/audio-capture.ts`, `lib/bf/audio.ts` | Frame-owned mic, PCM16 over WebSocket |
| BlankFrame assistant, frame-hosted app sessions, transcript analysis | `lib/host/assistant.ts`, `lib/host/session.ts`, `lib/host/analysis.ts` | AI SDK mock model (`lib/host/model/mock.ts`) with rule-based tool calls |
| Local store, grants, audit | `lib/host/store.ts`, `lib/data/`, `lib/host/grants.ts` | IndexedDB: Profile Vault and Interaction Log ([data architecture](data-architecture.md)) |
| Encryption at rest | `lib/crypto/` | WebCrypto; unlocks with a device key |
| Your data, export and import | `components/frame/data/`, `lib/data/portable.ts` | `bf-profile/1`, `bf-history/1` |
| Bridge host side, `@blankframe/sdk`, blocks | `lib/host/bridge-host.ts`, `packages/sdk`, `packages/blocks` | SDK wraps the MCP Apps client SDK |
| Identity (OIDC stand-in), User Context | `app/api/oidc/`, `lib/server/oidc.ts`, `lib/bf/context.ts` | Mock OP with JWKS |
| Install checks | `lib/host/install.ts`, `app/api/inspect/` | Card discovery, signatures, CSP, look-alikes |
| Demo labels | `components/frame/demo-guide.tsx`, `lib/host/demo-apps.ts` | Proof of concept only, not part of the profile |

**Mock apps** (each on its own origin):

| App | Mode / Level | Transport | Exercises |
|---|---|---|---|
| **Echo** (:4001) | app-hosted / L0 | AG-UI | Default chat, relay, anonymous token, `ui.page`, `ui.opening` |
| **Trip planner** (:4002) | app-hosted / L1 | A2A | A2A adapter, A2UI itinerary, MCP Apps map, OIDC one-tap, `ui.page`, `ui.opening` |
| **Notes** (:4003) | frame-hosted / L1 | MCP | Existing-MCP-server path, user's model, `ui.page`, `ui.openingTool` |
| **Night Deck** (:4004 agent, :4005 UI) | app-hosted / L2 | AG-UI + audio stream | Entry, persistent; restyled input bar; live audio; memory scope; own-account popup sign-in |
| **Calendar** (:4006) | frame-hosted / L2 | MCP | Month grid with sample events; handoff target; fallback check as a plain MCP App |

**Demo labels.** This is a front-end proof of concept, so the frame explains itself while people try it. All of it is on by default, and an amber **Demo** switch at the top right turns it off:

- a badge at the top saying what level the service is;
- a label pointing at the input bar saying whose AI gets the message;
- the placeholder "Click here", replacing the service's own;
- the suggestions dropdown: the service's `ui.input.suggestions`, every other demo app to open or add, and "What can this service see?".

The badge and the label are worked out from the service's card, so they can't disagree with it. A Level 2 service should leave about 120 px clear at the top right for the switch.

**Tests** (`npm test`, `npm run test:e2e`)

- **Vitest (179):**
  - JSON Patch, scopes, context envelopes (only granted, shareable,
    confirmed data), audio framing and control messages, look-alikes, CSP;
  - card signatures, manifest parsing, install preview, transcript analysis
    with no tools, origin-bound bridge transport;
  - grants, one-time grants, revocation and audit;
  - the relay: context injection only for granted scopes, history and state
    across runs, transcripts only when enabled, one run per thread, thread
    isolation between apps, the thread freed before `RUN_FINISHED`;
  - the A2A adapter, including interrupts and resume;
  - the two stores and migration, who can see what, export and import rules,
    and encryption (locked data can't be read, removed apps' rows don't open).
- **Playwright (45 tests), in Chromium:**
  - install by URL, turning off what an app can see, removing it from the sidebar, closing dialogs;
  - Level 0 AG-UI with sign-in and an interrupt; a signed-out anonymous install;
  - Trip planner: signed card, exact consent preview, A2UI, MCP Apps widget,
    one-time grant used up, handoff to Calendar;
  - Notes on the user's model; Calendar's entry view in an opaque-origin sandbox;
  - Night Deck: own UI, app-requested consent, shared state, input through a
    restyled bar;
  - the input bar: routing on send, changing service with no reload, files only
    after approval, and the sidebar;
  - live audio with a fake microphone (the test skips WebKit, which has none);
  - the assistant: "make BlankFrame pink", opening an app, usage;
  - demo labels: badge, AI label, suggestions through the real router, the switch;
  - a service's page colours and opening content; old replies staying hidden on load;
  - the developer docs and their worked examples;
  - the Your data panel, and moving a profile between browsers.
- **Configured but not yet run:** Firefox and WebKit.
- **Planned, not yet covered:** silent sign-in on reopen; Night Deck popup
  sign-in persisting across reloads; memory grant → revoke → gone from the
  next run (covered in unit tests only); consent UI spoofing; Calendar under
  a plain MCP Apps host harness.

---

## 19. Open questions and recommendations

**Recommendations (were open, user unsure):**

- **Q5 (building block delivery) → npm package.** Apps bundle `@blankframe/blocks` at a version they choose. This fits developer control: the host never injects code into an app's origin, and an app's UI doesn't change under it. The blocks are thin UI over the bridge, while the capabilities (audio, consent) live in the frame, so version drift is low-risk.
- **Q8 (upstreaming) → after the mock phase.** Prove the profile with the mock apps plus at least one real external app, then publish the spec openly. Propose `bf/entry`, `bf/persistent` and `bf/input` to MCP Apps first, since they're useful to any host. The Agent Card extension and `bf/agent` come later.

**Resolved in draft 0.4:**

- **Q-A, model proxy:** opt-in (§3.2).
- **Q-B, audio stream format:** `bf-audio/0` over WebSocket (§9.3). Revisit if an open realtime-voice standard emerges.
- **Q-C, cross-device sync:** out of scope for now (§1.3).
- **Q-D, app frame security policy:** apps must send the header, and the host checks it (§8.4).

**Resolved in draft 0.5:**

- **Q-G, what a service's opening may do:** no model, no User Context, no record and no questions; frame-hosted services can only name one read-only tool (§9.4).

**Still open:**

- **Q-E, spoken requests to BlankFrame:** the working assumption is in §9.2. Two things decide whether it holds: whether Jev takes text only, and how services that need live audio work, since they can't wait for a send and might hear the start of a request meant for BlankFrame.
- **Q-F, enforcing the rule on own chat inputs (§9.4):** a host can't reliably detect a text box inside a service's page, and there is no central store to reject apps. Likely a conformance check for developers and a warning at install.

None of these blocks the mock phase. The version checks in §4.1 happen at the start of implementation.

---

## 20. References

**MCP and MCP Apps**
- MCP Apps spec (stable 2026-01-26): https://modelcontextprotocol.io/seps/1865-mcp-apps-interactive-user-interfaces-for-mcp
- MCP Apps draft: https://github.com/modelcontextprotocol/ext-apps/tree/main/specification/draft
- MCP Server Cards (SEP-2127): https://modelcontextprotocol.io/seps/2127-mcp-server-cards.md
- IETF MCP discovery draft: https://datatracker.ietf.org/doc/draft-serra-mcp-discovery-uri/

**A2A and the Agentic AI Foundation**
- Agentic AI Foundation guide: https://intuitionlabs.ai/articles/agentic-ai-foundation-open-standards
- A2A agent cards: https://www.specification.website/spec/agent-readiness/a2a-agent-cards/

**AG-UI**
- AG-UI: https://github.com/ag-ui-protocol/ag-ui

**A2UI**
- A2UI 1.0: https://developers.googleblog.com/en/a2ui-1-0-generative-ui

**User context and memory**
- W3C AI Agent Memory Interop CG: https://www.w3.org/community/ai-agent-memory-interop/
- Interoperable Context letter coverage: https://www.i-scoop.eu/interoperable-context/
