// Echo — app-hosted, Level 0, AG-UI (spec §18). Exercises the default chat,
// the relay, OIDC one-tap profile delivery and an AG-UI 1.0 interrupt.

import {
  BF_EXT,
  json,
  lastUserText,
  preflight,
  readContext,
  serve,
  sleep,
  sse,
  unauthorized,
  verifyHostToken,
  originFor,
} from "./common";

export const ECHO_PORT = 4001;
const ORIGIN = originFor(ECHO_PORT);

const card = {
  name: "Echo",
  description: "Says back what you say. A minimal Level 0 agent.",
  version: "0.1.0",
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
          level: 0,
          ui: {
            opening: "start",
            page: {
              background: "#ece7fd",
              foreground: "#2e1065",
              muted: "#4c2a99",
              border: "#c9bcf5",
            },
            input: {
              placeholder: "Say anything",
              suggestions: ["hello", "delete everything"],
              theme: {
                background: "#ffffff",
                foreground: "#2e1065",
                border: "#6d28d9",
                accent: "#6d28d9",
                accentForeground: "#ffffff",
                radius: 28,
              },
            },
          },
          auth: { oidc: "preferred", ownAccounts: false },
          models: [{ provider: "mock", model: "echo-1" }],
          scopes: { install: ["openid", "profile"], runtime: [] },
        },
      },
    ],
  },
  skills: [
    {
      id: "echo",
      name: "Echo",
      description: "Repeats messages",
      tags: ["echo", "test"],
    },
  ],
};

interface RunInput {
  threadId: string;
  runId: string;
  messages: { role: string; content?: unknown }[];
  context?: { description: string; value: string }[];
  resume?: { interruptId: string; status: string }[];
}

async function* run(input: RunInput, sub: string) {
  const { threadId, runId } = input;
  yield { type: "RUN_STARTED", threadId, runId, protocolVersion: "1.0" };
  const say = async function* (text: string) {
    const messageId = `m_${runId}_${Math.random().toString(36).slice(2, 7)}`;
    yield { type: "TEXT_MESSAGE_START", messageId, role: "assistant" };
    for (const word of text.split(/(?<= )/)) {
      yield { type: "TEXT_MESSAGE_CONTENT", messageId, delta: word };
      await sleep(15);
    }
    yield { type: "TEXT_MESSAGE_END", messageId };
  };

  const resume = input.resume?.[0];
  if (resume) {
    yield* say(
      resume.status === "resolved"
        ? "Okay, deleted (pretend)."
        : "Okay, I kept everything.",
    );
    yield {
      type: "RUN_FINISHED",
      threadId,
      runId,
      outcome: { type: "success" },
    };
    return;
  }
  const text = lastUserText(input.messages);
  if (/\bdelete\b/i.test(text)) {
    yield* say("That would delete everything in this thread.");
    yield {
      type: "RUN_FINISHED",
      threadId,
      runId,
      outcome: {
        type: "interrupt",
        interrupts: [
          {
            id: `int_${runId}`,
            reason: "confirmation",
            message: "Delete everything?",
          },
        ],
      },
    };
    return;
  }
  if (text.trim() === "start") {
    yield* say("Say something and I'll say it back.");
    yield {
      type: "RUN_FINISHED",
      threadId,
      runId,
      outcome: { type: "success" },
    };
    return;
  }
  const ctx = readContext(input.context);
  const name = ctx.profile?.claims?.name;
  const who = sub.startsWith("install:")
    ? "anonymous install"
    : "signed-in user";
  yield* say(`${name ? `Hi ${name}! ` : ""}You said: “${text}” (${who}).`);
  yield { type: "RUN_FINISHED", threadId, runId, outcome: { type: "success" } };
}

export function startEcho() {
  return serve(ECHO_PORT, async (req) => {
    const url = new URL(req.url);
    const pre = preflight(req, url.pathname.startsWith("/.well-known"));
    if (pre) return pre;
    if (url.pathname === "/.well-known/agent-card.json")
      return json(req, card, 200, true);
    if (url.pathname === "/agui" && req.method === "POST") {
      let sub: string;
      try {
        sub = String((await verifyHostToken(req, ORIGIN)).sub);
      } catch (e) {
        return unauthorized(req, (e as Error).message);
      }
      return sse(req, run((await req.json()) as RunInput, sub));
    }
    return json(req, { error: "not found" }, 404);
  });
}
