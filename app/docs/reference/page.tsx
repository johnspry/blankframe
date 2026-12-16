import type { Metadata } from "next";
import { PageHeader } from "@/components/docs/content";

export const metadata: Metadata = { title: "Quick reference" };

const SCOPES: [string, string, string][] = [
  ["openid", "install", "Signed-in tokens instead of anonymous ones"],
  ["profile", "install", "Name, pronouns, language, time zone, picture"],
  ["email", "install", "Email address"],
  [
    "context.preferences.read[:group]",
    "install",
    "Shareable preferences, all or one group",
  ],
  [
    "context.memory.read:<topic>",
    "runtime",
    "Shareable memory on one topic, such as music",
  ],
  ["audio.input", "runtime", "The microphone, while it’s on"],
  ["apps.open", "install", "Open the person’s other apps"],
  ["handoff.receive", "install", "Be offered things sent from other apps"],
];

const SDK: [string, string][] = [
  ["connect({ name, version })", "Connect your page to BlankFrame"],
  [
    "client.agent.run({ threadId?, messages })",
    "Start a run; returns { runId, threadId }",
  ],
  [
    "client.agent.onEvent(({ event }) => …)",
    "Every AG-UI event from your runs",
  ],
  [
    "client.context.request(scopes, reason)",
    "Ask for runtime scopes; returns { granted, denied }",
  ],
  ["client.context.get()", "Read granted context envelopes"],
  [
    "client.input.onInput(({ text, files }) => …)",
    "Messages from the input bar, routed to you",
  ],
  [
    "client.input.configure({ placement, width, placeholder, suggestions, theme })",
    "Move, resize or restyle the input bar",
  ],
  ["client.audio.onTranscript(cb)", "Transcripts from your audio server"],
];

const EVENTS: [string, string][] = [
  [
    "RUN_STARTED / RUN_FINISHED",
    "Start and end every run. End with outcome interrupt to ask a question.",
  ],
  ["TEXT_MESSAGE_START / _CONTENT / _END", "Stream a reply"],
  ["STATE_SNAPSHOT / STATE_DELTA", "Shared state BlankFrame stores per thread"],
  ["CUSTOM name “a2ui”", "An array of A2UI v1.0 messages"],
  ["CUSTOM name “mcp-app”", "{ uri, html, title?, toolInput?, toolResult? }"],
];

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <table>
      <thead>
        <tr>
          {head.map((h) => (
            <th key={h}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r[0]}>
            {r.map((c, i) => (
              <td key={i}>{i === 0 ? <code>{c}</code> : c}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function Reference() {
  return (
    <>
      <PageHeader
        title="Quick reference"
        lead="The tables you’ll reach for most. Every field and method is in the full developer guide, docs/developer-guide.md in the repository."
      />

      <h2>Well-known addresses</h2>
      <Table
        head={["Path", "What"]}
        rows={[
          [
            "/.well-known/agent-card.json",
            "A2A Agent Card, for apps that run their own agent",
          ],
          [
            "/.well-known/mcp/server-card.json",
            "MCP Server Card, for tools run by the person’s model",
          ],
          [
            "<browser>/api/oidc/jwks",
            "BlankFrame’s public keys, for checking tokens",
          ],
        ]}
      />

      <h2>Card extension params</h2>
      <p>
        In <code>capabilities.extensions</code>, under{" "}
        <code>https://blankframe.dev/ext/app/v0</code>:
      </p>
      <Table
        head={["Field", "Meaning"]}
        rows={[
          [
            "mode",
            "app-hosted (you run the agent) or browser-hosted (the person’s model runs your MCP tools)",
          ],
          ["level", "0 chat, 1 chat with cards, 2 your own page"],
          ["transport", '{ agui: "/agui" } or an A2A interface'],
          ["ui.entry", "Level 2: your page’s address, or a ui:// resource"],
          [
            "ui.input",
            "The input bar: { placement, width, placeholder, suggestions, theme }",
          ],
          [
            "ui.page",
            "Levels 0 and 1: chat colours, { background, foreground, muted?, border? }",
          ],
          [
            "ui.opening",
            "Levels 0 and 1, app-hosted: sent to your agent, unseen, when your app first opens",
          ],
          [
            "ui.openingTool",
            "Levels 0 and 1, browser-hosted: a read-only tool called when your app first opens",
          ],
          ["scopes", "{ install: [...], runtime: [...] }"],
          [
            "audio",
            '{ input: ["stream"], formats: ["pcm16"], stream: "wss://…" }',
          ],
          ["auth", '{ oidc: "preferred" }, ownAccounts'],
        ]}
      />

      <h2>Scopes</h2>
      <Table head={["Scope", "Asked", "Gives you"]} rows={SCOPES} />

      <h2>AG-UI events you’ll send</h2>
      <Table head={["Event", "Use"]} rows={EVENTS} />

      <h2>SDK, for Level 2 pages</h2>
      <Table head={["Call", "Does"]} rows={SDK} />

      <h2>Testing in development</h2>
      <Table
        head={["Thing", "How"]}
        rows={[
          ["npm run examples", "The four guide examples, on ports 5101–5104"],
          ["npm run dev:all", "BlankFrame, its demo apps and these examples"],
          [
            "/tool_name {json}",
            "In a browser-hosted app’s chat: call one of your MCP tools directly",
          ],
          [
            "Demo switch, top right",
            "Turns off BlankFrame’s labels and suggestions, and brings back your placeholder",
          ],
          [
            "BF_HOST_ORIGIN",
            "Where your app expects BlankFrame, if not http://localhost:3000",
          ],
        ]}
      />
    </>
  );
}
