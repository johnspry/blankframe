// Hello agent: the smallest useful BlankFrame app.
// Level 0 (BlankFrame draws the chat), app-hosted (this server is the agent).
//
//   npx tsx examples/hello-agent/server.ts
//   then add localhost:5101 in BlankFrame.

import {
  aboutPage,
  json,
  lastUserText,
  preflight,
  readContext,
  serve,
  sse,
  verifyRequest,
  words,
} from "../_lib/http";

const PORT = 5101;
const ORIGIN = `http://localhost:${PORT}`;

// #region card
const card = {
  name: "Hello agent",
  description: "Greets you by name and remembers nothing.",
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
          level: 0,
          auth: { oidc: "preferred" },
          scopes: { install: ["openid", "profile"], runtime: [] },
        },
      },
    ],
  },
  skills: [
    {
      id: "hello",
      name: "Say hello",
      description: "Greets you",
      tags: ["demo"],
    },
  ],
};
// #endregion card

interface RunInput {
  threadId: string;
  runId: string;
  messages: { role: string; content?: unknown }[];
  context?: { description: string; value: string }[];
  resume?: { interruptId: string; status: "resolved" | "cancelled" }[];
}

// #region run
async function* run(input: RunInput) {
  const { threadId, runId } = input;
  yield { type: "RUN_STARTED", threadId, runId };

  // #region resume
  // The user answered our question from an earlier run.
  const answer = input.resume?.[0];
  if (answer) {
    yield* words(
      `m_${runId}`,
      answer.status === "resolved"
        ? "Done. Let's start over."
        : "Okay, nothing changed.",
    );
    yield {
      type: "RUN_FINISHED",
      threadId,
      runId,
      outcome: { type: "success" },
    };
    return;
  }
  // #endregion resume

  const text = lastUserText(input.messages);

  // #region interrupt
  // Ask before doing anything the user can't undo.
  if (/\breset\b/i.test(text)) {
    yield {
      type: "RUN_FINISHED",
      threadId,
      runId,
      outcome: {
        type: "interrupt",
        interrupts: [
          {
            id: `confirm_${runId}`,
            reason: "confirmation",
            message: "Reset our conversation?",
          },
        ],
      },
    };
    return;
  }
  // #endregion interrupt

  // #region greet
  // Only present if the user ticked "See your name…" when adding the app.
  const name = readContext(input.context).profile?.claims?.name;
  yield* words(
    `m_${runId}`,
    `${name ? `Hello, ${name}!` : "Hello!"} You said: ${text}`,
  );
  // #endregion greet

  yield { type: "RUN_FINISHED", threadId, runId, outcome: { type: "success" } };
}
// #endregion run

// #region server
serve(PORT, async (req) => {
  const url = new URL(req.url);
  const pre = preflight(req);
  if (pre) return pre;

  if (url.pathname === "/.well-known/agent-card.json")
    return json(req, card, { isPublic: true });

  if (url.pathname === "/agui" && req.method === "POST") {
    const user = await verifyRequest(req, ORIGIN);
    if (!user) return json(req, { error: "invalid token" }, { status: 401 });
    return sse(req, run((await req.json()) as RunInput));
  }
  if (url.pathname === "/") return aboutPage(card.name, PORT, "first-app");
  return json(req, { error: "not found" }, { status: 404 });
});
// #endregion server
