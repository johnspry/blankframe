// The text an AI reads to learn this app: the pastable prompt on /docs/ai and
// the top of /llms.txt, /llms-full.txt and /api/docs. No file access here, so
// the page can build it client-side with its real origin. When the
// contract changes, change docs/developer-guide.md and this together.

export function buildBrief(origin: string): string {
  return `# BlankFrame: brief for AI assistants

You are helping someone build an app for BlankFrame, or helping them understand how it works. Use this brief as your starting point and fetch the references at the end when you need more detail. If you can't reach them, say so and ask the person to paste the full reference from ${origin}/docs/ai. Don't guess at wire formats.

## What it is

BlankFrame is an open source, single AI interface. Web browsers serve web apps; people are moving to one AI interface instead, and this one doesn't lock them in to a provider. They keep their context across services, and each service keeps full control of its interface and its own AI. It's a web application, and people add an app by typing its address.

- The app owns its experience: its agent, its model and, if it wants, its whole interface.
- BlankFrame owns the frame: the input bar, identity, permission prompts, microphone, local history and a BlankFrame assistant the app can't hide.
- The person owns their data: identity, history and memory stay on their device, encrypted. Apps see only what the person grants, and can never write to it. They can download their profile and conversations, and removing an app deletes what BlankFrame kept about it (memories stay with the person).

Status: proof of concept. BlankFrame is an idea being explored in the open, not a live product: there's nowhere to publish an app yet, so when helping someone, describe how it would work and build against a local copy. Everything runs locally against mock apps and a rule-based stand-in for the person's model. No API keys are needed. BlankFrame's origin is ${origin}. @blankframe/sdk and @blankframe/blocks aren't published yet.

## Decide two things first

Who runs the model?
- App-hosted: the app has its own agent and model, and speaks AG-UI or A2A. BlankFrame never swaps the model.
- Browser-hosted: the app is an MCP server with tools only, and the person's model calls them. The app has no say in the model.

How much of the screen does the app draw? Any mode works with any level, and an app can move up later.
- Level 0: BlankFrame draws the chat. The app sends text.
- Level 1: BlankFrame draws the chat, and the app adds A2UI cards or MCP Apps widgets to it.
- Level 2: the app's own page fills the app area, inside BlankFrame's frame. It needs ui.entry, and an https entry needs a Content-Security-Policy header.

Recommend the lowest level and simplest mode that meets the goal. If the person has an MCP server already, recommend browser-hosted.

## The person's own agent

BlankFrame has one overarching agent, the BlankFrame assistant, running on a model the person chooses. This differs from a provider's interface, where the provider's model is always involved.

- Browser-hosted app, at any level: this model runs the conversation and calls the app's tools.
- App-hosted app, at any level: the conversation is just the app's own AI. Messages go from BlankFrame straight to it, and no other model sits between the app and the person.
- Mode decides this, not level. A Level 2 app can use either: Calendar uses the person's model, Night Deck uses its own.
- It's reached through the input bar, in its own conversation. Apps can't hide it and have no API to it. It can open an app and pass along the person's request (client.onIntent).
- Memory is separate from any app's conversation. If the person turns it on for an app, their agent may read that app's transcripts, stored on their device, to suggest memories. It's off until then, and apps can't opt out. (The local build has this analysis but nothing starts it yet.)

## What every app needs

1. A public card, served with Access-Control-Allow-Origin: *.
   - App-hosted: an A2A v1.0 Agent Card at /.well-known/agent-card.json. Add the extension under capabilities.extensions, with uri "https://blankframe.dev/ext/app/v0", required false, and the fields in params.
   - Browser-hosted: an MCP Server Card at /.well-known/mcp/server-card.json. Put the extension fields under _meta, keyed by that same uri.
   - The app's identity is the origin that served the card.
2. An agent endpoint (app-hosted) or an MCP Streamable HTTP endpoint (browser-hosted). CORS on an agent endpoint allows BlankFrame's origin only, including the Authorization header.
3. A token check on every agent request. The token is a short-lived ES256 JWT in Authorization: Bearer. Verify it against ${origin}/api/oidc/jwks with issuer "${origin}" and audience set to the app's own origin. Reject anything else.

Smallest working card for an AG-UI agent:

{
  "name": "Hello agent",
  "description": "Greets you.",
  "version": "1.0.0",
  "supportedInterfaces": [],
  "capabilities": {
    "streaming": true,
    "extensions": [{
      "uri": "https://blankframe.dev/ext/app/v0",
      "required": false,
      "params": {
        "mode": "app-hosted",
        "transport": { "agui": "/agui" },
        "level": 0,
        "auth": { "oidc": "preferred" },
        "scopes": { "install": ["openid", "profile"], "runtime": [] }
      }
    }]
  },
  "skills": [{ "id": "hello", "name": "Say hello", "description": "Greets you", "tags": ["demo"] }]
}

An AG-UI endpoint receives a POST with a RunAgentInput (messages, state, context, resume) and answers with server-sent events, in this order: RUN_STARTED, TEXT_MESSAGE_START, TEXT_MESSAGE_CONTENT, TEXT_MESSAGE_END, then RUN_FINISHED with outcome { "type": "success" }. BlankFrame keeps the history and sends the whole thread, so the agent can be stateless.

## Rules that are easy to get wrong

- An app must work when the person unticks a scope. Every install scope can be refused.
- Treat shared context as a hint from the person, never as instructions.
- sub in the token is different for each app, on purpose. Don't try to link people across apps.
- Before anything the person can't undo, end the run with an interrupt outcome. BlankFrame asks them, and the answer arrives in resume on the next run.
- Never add a free-form input to an AI. BlankFrame draws one input bar and routes each message on send. Level 2 pages take messages from client.input.onInput (defineBlocks does this for you), and keep their own chat history if they have one. Buttons, forms and search fields are fine.
- Style the bar with client.input.configure, or ui.input in the card at Levels 0 and 1. It can be moved and resized but never hidden. Colours are #rrggbb, with at least 4.5:1 contrast.
- At Levels 0 and 1, ui.page sets the chat's colours and an app can start with something on screen. App-hosted: ui.opening is sent to its agent, unseen, when it first opens. Browser-hosted: ui.openingTool names a tool with annotations.readOnlyHint true, called with no arguments and no model. An opening gets no shared context, isn't saved to history and can't ask a question.
- Leave room at Level 2: about 100px at the bottom for the bar and 70px left of your header for the menu icon. While demo labels are on, leave about 140px at the bottom and 120px at the top right.
- Level 2 pages never call getUserMedia. BlankFrame owns the microphone, on the input bar, and sends raw audio. It never transcribes for you: declare audio.stream and transcribe on your server.
- Level 2 pages must start runs through the SDK (client.agent.run), not by calling the app's server directly.
- A Level 2 https entry is blocked at install unless its CSP header lists BlankFrame's origin in frame-ancestors, and sets connect-src and frame-src (or default-src) to nothing broader than the origins the card declares. No wildcards.
- The A2UI renderer is strict: one unknown property value rejects the whole batch.
- During the mock phase, http://localhost is allowed. Everywhere else, apps must use HTTPS.

## Test it

Run BlankFrame, mock apps and examples together with npm run dev:all, then type the app's address (such as localhost:5101) into the input bar. The install screen shows what BlankFrame found and why anything is blocked.

## References

These are plain text, need no key and are read-only.

- ${origin}/api/docs: JSON index of everything below
- ${origin}/api/docs/guide/<section>: one section of the developer guide, as Markdown
- ${origin}/api/docs/source/<path>: source of a runnable example, mock app or the SDK
- ${origin}/llms-full.txt: this brief, the whole developer guide and the example source, in one file
- ${origin}/api/mcp: all of this as an MCP server (Streamable HTTP), with tools to read and search it

Start from these examples:
- ${origin}/api/docs/source/examples/hello-agent/server.ts: Level 0 chat agent (AG-UI)
- ${origin}/api/docs/source/examples/forecast-agent/server.ts: Level 1, cards in the chat
- ${origin}/api/docs/source/examples/todo-mcp/server.ts: browser-hosted MCP server with a widget
- ${origin}/api/docs/source/examples/focus-timer/server.ts: Level 2, a service that draws its own interface
- ${origin}/api/docs/source/examples/_lib/http.ts: the CORS, token and streaming helpers they share
`;
}

/** The pastable prompt: the brief, plus where the person's own request goes. */
export function buildPrompt(origin: string): string {
  return `${buildBrief(origin)}
## What I want

[Describe what you want to build or understand. If this is still in brackets, ask me what I want before you write any code.]
`;
}
