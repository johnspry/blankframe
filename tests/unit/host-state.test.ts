// Grants, audit, the relay (context injection, transcripts, limits) and the
// AG-UI / A2A adapters, against IndexedDB (fake-indexeddb) and fake fetches.
import { describe, expect, it } from "vitest";
import { GrantManager, PromptLimiter } from "@/lib/host/grants";
import { Relay, RelayBusyError } from "@/lib/host/relay/relay";
import { AppSession } from "@/lib/host/session";
import { runA2a, toA2aRequest } from "@/lib/host/relay/a2a";
import { RESUME_MIME, A2UI_MIME } from "@/lib/host/relay/events";
import { collect, installed, openStore, sseFetch, userData } from "./helpers";

describe("GrantManager", () => {
  it("records every grant, revoke and denial in the audit log", async () => {
    const store = await openStore();
    const g = new GrantManager(store);
    await g.grant("https://a.example", "profile", { via: "install" });
    await g.recordDenial("https://a.example", "email");
    await g.revoke("https://a.example", "profile");
    const kinds = (await store.listAudit("https://a.example")).map(
      (e) => `${e.kind}:${e.scope}`,
    );
    expect(kinds).toEqual(["grant:profile", "deny:email", "revoke:profile"]);
    expect(await g.activeScopes("https://a.example")).toEqual([]);
  });

  it("uses up one-time grants on delivery and drops expired ones", async () => {
    const store = await openStore();
    const g = new GrantManager(store);
    await g.grant("https://a.example", "context.memory.read:music", {
      via: "runtime",
      duration: "once",
    });
    await g.grant("https://a.example", "profile", { via: "install" });
    await g.grant("https://a.example", "email", {
      via: "runtime",
      expiresAt: new Date(Date.now() - 1000).toISOString(),
    });
    expect((await g.takeForDelivery("https://a.example")).sort()).toEqual([
      "context.memory.read:music",
      "profile",
    ]);
    expect(await g.takeForDelivery("https://a.example")).toEqual(["profile"]);
  });

  it("clears session grants on start", async () => {
    const store = await openStore();
    const g = new GrantManager(store);
    await g.grant("https://a.example", "profile", {
      via: "runtime",
      duration: "session",
    });
    await g.clearSessionGrants();
    expect(await g.activeScopes("https://a.example")).toEqual([]);
  });
});

describe("PromptLimiter", () => {
  it("stops prompting after a refusal and caps prompts per minute", () => {
    let now = 0;
    const l = new PromptLimiter(3, () => now);
    l.refuse("a", "audio.input");
    expect(l.mayPrompt("a", "audio.input")).toBe(false);
    expect([1, 2, 3, 4].map((i) => l.mayPrompt("a", `s${i}`))).toEqual([
      true,
      true,
      true,
      false,
    ]);
    now = 61_000;
    expect(l.mayPrompt("a", "s5")).toBe(true);
  });
});

const run = (threadId: string, runId = "r") => [
  { type: "RUN_STARTED", threadId, runId },
  { type: "TEXT_MESSAGE_START", messageId: "m1", role: "assistant" },
  { type: "TEXT_MESSAGE_CONTENT", messageId: "m1", delta: "Hi" },
  { type: "TEXT_MESSAGE_END", messageId: "m1" },
  { type: "STATE_SNAPSHOT", snapshot: { bpm: 120 } },
  { type: "STATE_DELTA", delta: [{ op: "replace", path: "/bpm", value: 124 }] },
  { type: "RUN_FINISHED", threadId, runId, outcome: { type: "success" } },
];

/** `scopes` are granted; `declared` (default: the same) are in the app's card. */
async function relayWith(
  opts: { transcripts?: boolean; scopes?: string[]; declared?: string[] } = {},
) {
  const store = await openStore();
  const grants = new GrantManager(store);
  const app = installed(
    { transcriptsEnabled: opts.transcripts ?? true },
    { scopes: { install: [], runtime: opts.declared ?? opts.scopes ?? [] } },
  );
  await store.putApp(app);
  for (const s of opts.scopes ?? [])
    await grants.grant(app.id, s, { via: "runtime" });
  const { fetchImpl, calls } = sseFetch(run("t1"));
  const relay = new Relay({
    store,
    grants,
    getUserData: async () => userData,
    getToken: async () => "tok",
    fetchImpl,
  });
  return { store, grants, app, relay, calls };
}

describe("Relay", () => {
  it("sends only granted context, with the token, and audits each delivery", async () => {
    const { relay, app, calls, store } = await relayWith({
      scopes: ["context.memory.read:music"],
    });
    await collect(
      relay.run(app, {
        threadId: "t1",
        messages: [{ role: "user", content: "hello" }],
      }),
    );
    const body = JSON.parse(String(calls[0].init.body));
    expect(
      (calls[0].init.headers as Record<string, string>).Authorization,
    ).toBe("Bearer tok");
    expect(
      body.context.map((c: { description: string }) => c.description),
    ).toEqual(["bf-context:context.memory.read:music"]);
    expect(JSON.stringify(body)).not.toContain("Sam");
    expect(JSON.stringify(body)).not.toContain("Secret playlist");
    const audit = await store.listAudit(app.id);
    expect(
      audit.filter((a) => a.kind === "context-delivery").map((a) => a.scope),
    ).toEqual(["context.memory.read:music"]);
  });

  it("never sends a granted scope the app didn't declare", async () => {
    const { relay, app, calls } = await relayWith({
      scopes: ["context.memory.read:music", "context.memory.read:travel"],
      declared: ["context.memory.read:music"],
    });
    await collect(
      relay.run(app, {
        threadId: "t1",
        messages: [{ role: "user", content: "hello" }],
      }),
    );
    const body = JSON.parse(String(calls[0].init.body));
    expect(
      body.context.map((c: { description: string }) => c.description),
    ).toEqual(["bf-context:context.memory.read:music"]);
    expect(JSON.stringify(body)).not.toContain("Window seats");
  });

  it("keeps history and state across runs, and stores transcripts only when enabled", async () => {
    const on = await relayWith();
    await collect(
      on.relay.run(on.app, {
        threadId: "t1",
        messages: [{ role: "user", content: "one" }],
      }),
    );
    expect(await on.relay.lastState(on.app, "t1")).toEqual({ bpm: 124 });
    await collect(
      on.relay.run(on.app, {
        threadId: "t1",
        messages: [{ role: "user", content: "two" }],
      }),
    );
    const second = JSON.parse(String(on.calls[1].init.body));
    expect(second.messages.map((m: { content: string }) => m.content)).toEqual([
      "one",
      "Hi",
      "two",
    ]);
    expect(second.state).toEqual({ bpm: 124 });
    expect((await on.store.listMessages("t1")).map((m) => m.text)).toEqual([
      "one",
      "Hi",
      "two",
      "Hi",
    ]);

    const off = await relayWith({ transcripts: false });
    await collect(
      off.relay.run(off.app, {
        threadId: "t1",
        messages: [{ role: "user", content: "one" }],
      }),
    );
    expect(await off.store.listMessages("t1")).toEqual([]);
  });

  it("refuses a second concurrent run on the same thread", async () => {
    const { relay, app } = await relayWith();
    const first = relay.run(app, { threadId: "t1", messages: [] });
    await first.next();
    await expect(
      relay.run(app, { threadId: "t1", messages: [] }).next(),
    ).rejects.toBeInstanceOf(RelayBusyError);
    await collect(first);
  });

  it("frees the thread before RUN_FINISHED reaches the app, so its next turn can start at once", async () => {
    const { relay, app } = await relayWith();
    const it1 = relay.run(app, {
      threadId: "t1",
      messages: [{ role: "user", content: "one" }],
    });
    for await (const { event } of it1) {
      if (event.type === "RUN_FINISHED") {
        // Without pulling past the terminal event, start the next run.
        const next = await relay
          .run(app, {
            threadId: "t1",
            messages: [{ role: "user", content: "two" }],
          })
          .next();
        expect(next.value?.event.type).toBe("RUN_STARTED");
        break;
      }
    }
  });

  it("won't let an app read another app's thread", async () => {
    const { relay, app, store, calls } = await relayWith();
    await collect(
      relay.run(app, {
        threadId: "t1",
        messages: [{ role: "user", content: "x" }],
      }),
    );
    const other = installed(
      {},
      { id: "https://other.example", origin: "https://other.example" },
    );
    await store.putApp(other);
    const before = calls.length;
    const events = await collect(
      relay.run(other, { threadId: "t1", messages: [] }),
    );
    expect(events.map((e) => e.event)).toContainEqual(
      expect.objectContaining({
        type: "RUN_ERROR",
        message: expect.stringMatching(/another app/),
      }),
    );
    expect(calls.length).toBe(before); // nothing was sent to the other app
  });
});

describe("A2A adapter", () => {
  const input = {
    threadId: "ctx1",
    runId: "r1",
    messages: [{ id: "u1", role: "user" as const, content: "Plan Japan" }],
    state: {},
    tools: [],
    context: [
      {
        description: "bf-context:profile",
        value: JSON.stringify({
          v: "bf-context/0",
          scope: "profile",
          claims: { name: "Sam" },
        }),
      },
    ],
    forwardedProps: undefined,
  };

  it("maps the last user message and granted context to SendStreamingMessage", () => {
    const req = toA2aRequest(input as never, 7) as unknown as {
      jsonrpc: string;
      id: number;
      method: string;
      params: {
        message: {
          role: string;
          taskId?: string;
          parts: { text?: string; mediaType?: string }[];
          metadata?: Record<string, unknown[]>;
        };
      };
    };
    expect(req).toMatchObject({
      jsonrpc: "2.0",
      id: 7,
      method: "SendStreamingMessage",
    });
    expect(req.params.message.role).toBe("ROLE_USER");
    expect(req.params.message.parts[0]).toEqual({ text: "Plan Japan" });
    expect(req.params.message.metadata!["bf-context"][0]).toMatchObject({
      claims: { name: "Sam" },
    });
  });

  it("sends a resume as a data part on the waiting task", () => {
    const req = toA2aRequest(
      {
        ...input,
        messages: [],
        resume: [{ interruptId: "task9", status: "resolved" }],
      } as never,
      1,
    ) as unknown as {
      params: { message: { taskId?: string; parts: { mediaType?: string }[] } };
    };
    expect(req.params.message.taskId).toBe("task9");
    expect(
      req.params.message.parts.some(
        (p: { mediaType?: string }) => p.mediaType === RESUME_MIME,
      ),
    ).toBe(true);
  });

  it("turns artifacts into A2UI events and INPUT_REQUIRED into an AG-UI interrupt", async () => {
    const frames = [
      {
        jsonrpc: "2.0",
        id: 1,
        result: {
          task: {
            id: "task9",
            contextId: "ctx1",
            status: { state: "TASK_STATE_WORKING" },
          },
        },
      },
      {
        jsonrpc: "2.0",
        id: 1,
        result: {
          artifactUpdate: {
            taskId: "task9",
            artifact: {
              artifactId: "a",
              parts: [{ data: [{ version: "1.0" }], mediaType: A2UI_MIME }],
            },
          },
        },
      },
      {
        jsonrpc: "2.0",
        id: 1,
        result: {
          statusUpdate: {
            taskId: "task9",
            status: {
              state: "TASK_STATE_INPUT_REQUIRED",
              message: { role: "ROLE_AGENT", parts: [{ text: "Book it?" }] },
            },
          },
        },
      },
    ];
    // The agent echoes the JSON-RPC id it was sent.
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      const { id } = JSON.parse(String(init.body));
      const body = frames
        .map((f) => `data: ${JSON.stringify({ ...f, id })}\n\n`)
        .join("");
      return new Response(body, {
        headers: { "Content-Type": "text/event-stream" },
      });
    }) as unknown as typeof fetch;
    const events = await collect(
      runA2a(
        "https://t.example/a2a",
        input as never,
        "tok",
        new AbortController().signal,
        fetchImpl,
      ),
    );
    expect(events.find((e) => e.type === "CUSTOM")).toMatchObject({
      name: "a2ui",
    });
    const last = events[events.length - 1] as {
      type: string;
      outcome?: { type: string; interrupts: { id: string }[] };
    };
    expect(last.type).toBe("RUN_FINISHED");
    expect(last.outcome).toMatchObject({
      type: "interrupt",
      interrupts: [{ id: "task9" }],
    });
  });
});

describe("A service's opening", () => {
  const withOpening = (app: ReturnType<typeof installed>) => ({
    ...app,
    descriptor: {
      ...app.descriptor,
      ui: { ...app.descriptor.ui, opening: "start" },
    },
  });

  it("carries no context, uses up no grant and leaves no record", async () => {
    const { store, grants, app, relay, calls } = await relayWith({
      scopes: ["profile"],
    });
    await grants.grant(app.id, "context.memory.read:music", {
      via: "runtime",
      duration: "once",
    });
    const events = await collect(relay.opening(withOpening(app), "t1"));
    expect(events.some((e) => e.event.type === "TEXT_MESSAGE_CONTENT")).toBe(
      true,
    );

    const sent = JSON.parse(String(calls[0].init?.body));
    expect(sent.context).toEqual([]);
    expect(sent.messages.map((m: { content: string }) => m.content)).toEqual([
      "start",
    ]);
    expect(await grants.activeScopes(app.id)).toContain(
      "context.memory.read:music",
    );
    expect(await store.listMessages("t1")).toEqual([]);
    expect(await relay.history(app, "t1")).toEqual([]);
    expect(
      (await store.listAudit(app.id)).filter(
        (a) => a.kind === "context-delivery",
      ),
    ).toEqual([]);
  });

  it("can't ask the person a question", async () => {
    const store = await openStore();
    const grants = new GrantManager(store);
    const app = withOpening(installed());
    await store.putApp(app);
    const { fetchImpl } = sseFetch([
      { type: "RUN_STARTED", threadId: "t1", runId: "r" },
      {
        type: "RUN_FINISHED",
        threadId: "t1",
        runId: "r",
        outcome: {
          type: "interrupt",
          interrupts: [{ id: "i", message: "Allow?" }],
        },
      },
    ]);
    const relay = new Relay({
      store,
      grants,
      getUserData: async () => userData,
      getToken: async () => "tok",
      fetchImpl,
    });
    const last = (await collect(relay.opening(app, "t1"))).at(-1)!.event as {
      outcome?: { type: string };
    };
    expect(last.outcome?.type).toBe("success");
  });

  it("does nothing for a service without one", async () => {
    const { app, relay, calls } = await relayWith();
    expect(await collect(relay.opening(app, "t1"))).toEqual([]);
    expect(calls).toEqual([]);
  });

  it("calls a browser-hosted app's tool only if it's marked read-only, and without the person's model", async () => {
    const app = {
      ...installed(),
      descriptor: { ...installed().descriptor, name: "Notes" },
    };
    const session = new AppSession(app, "mock:scripted");
    const called: string[] = [];
    const fake = session as unknown as {
      connect: () => Promise<void>;
      tools: unknown[];
      client: unknown;
    };
    fake.connect = async () => {};
    fake.tools = [
      { name: "list", inputSchema: {}, annotations: { readOnlyHint: true } },
      { name: "wipe", inputSchema: {} },
    ];
    fake.client = {
      callTool: async ({ name }: { name: string }) => (
        called.push(name),
        { content: [] }
      ),
    };
    const input = { threadId: "t", runId: "r" } as unknown as Parameters<
      AppSession["runOpeningTool"]
    >[1];
    const signal = new AbortController().signal;
    await collect(session.runOpeningTool("wipe", input, signal));
    await collect(session.runOpeningTool("missing", input, signal));
    expect(called).toEqual([]);
    await collect(session.runOpeningTool("list", input, signal));
    expect(called).toEqual(["list"]);
  });
});
