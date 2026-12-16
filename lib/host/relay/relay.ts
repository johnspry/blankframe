// Agent Relay (spec §7). Runs in the user's browser. It adds only granted
// User Context, never rewrites messages or swaps models, records
// user/assistant text per the user's transcript setting, and keeps the
// latest state snapshot per thread.

import type { AgentRunParams } from "@/lib/bf/bridge";
import { buildContextEntries, type UserData } from "@/lib/bf/context";
import { applyPatch, type PatchOp } from "@/lib/bf/jsonpatch";
import { isDeclared } from "@/lib/bf/scopes";
import type { GrantManager } from "../grants";
import type { HostStore, InstalledApp } from "../store";
import { runA2a } from "./a2a";
import { runAgui } from "./agui";
import {
  EventType,
  newId,
  type AgentEvent,
  type RunAgentInput,
} from "./events";

export interface RelayEvent {
  runId: string;
  threadId: string;
  event: AgentEvent;
}

type Message = RunAgentInput["messages"][number];

interface ThreadMemory {
  /** The app that owns the thread. Checked on every access, cached or not. */
  appId: string;
  messages: Message[];
  state: unknown;
  loaded: boolean;
}

export interface RelayDeps {
  store: HostStore;
  grants: GrantManager;
  getUserData: () => Promise<UserData>;
  getToken: (app: InstalledApp) => Promise<string>;
  /** For browser-hosted apps the relay hands off to an app session instead. */
  runBrowserHosted?: (
    app: InstalledApp,
    input: RunAgentInput,
    signal: AbortSignal,
  ) => AsyncIterable<AgentEvent>;
  /** A browser-hosted app's opening: calls one read-only tool, with no model. */
  runOpeningTool?: (
    app: InstalledApp,
    tool: string,
    input: RunAgentInput,
    signal: AbortSignal,
  ) => AsyncIterable<AgentEvent>;
  fetchImpl?: typeof fetch;
  runTimeoutMs?: number;
  maxRunsPerApp?: number;
}

export class RelayBusyError extends Error {}

/** Context scopes are those that carry user data; device/apps scopes don't. */
function isContextScope(scope: string) {
  return (
    scope === "profile" || scope === "email" || scope.startsWith("context.")
  );
}

export class Relay {
  private threads = new Map<string, ThreadMemory>();
  private active = new Map<string, AbortController>(); // runId -> controller
  private activeByApp = new Map<string, Set<string>>();
  private activeThreads = new Set<string>();

  constructor(private deps: RelayDeps) {}

  /**
   * Drops the in-memory copy of an app's threads, after its history changed
   * outside a run (removed, deleted, or saving turned off). Otherwise the next
   * run would hand the app the old messages, or write them back.
   */
  forgetApp(appId: string) {
    for (const [id, t] of this.threads)
      if (t.appId === appId) this.threads.delete(id);
  }

  forgetThread(threadId: string) {
    this.threads.delete(threadId);
  }

  private async thread(
    app: InstalledApp,
    threadId: string,
  ): Promise<ThreadMemory> {
    let t = this.threads.get(threadId);
    if (t && t.appId !== app.id)
      throw new Error("That thread belongs to another app.");
    if (!t) {
      const stored = await this.deps.store.getThread(threadId);
      if (stored && stored.appId !== app.id)
        throw new Error("That thread belongs to another app.");
      t = { appId: app.id, messages: [], state: undefined, loaded: false };
      this.threads.set(threadId, t);
    }
    if (!t.loaded) {
      t.loaded = true;
      const stored = await this.deps.store.getThread(threadId);
      if (stored) {
        t.state = stored.lastState;
        t.messages = (await this.deps.store.listMessages(threadId)).map(
          (m) => ({
            id: `stored_${m.id}`,
            role: m.role,
            content: m.text,
          }),
        ) as Message[];
      }
    }
    return t;
  }

  /** Thread history for an app, loaded from the local store when it exists. */
  async history(app: InstalledApp, threadId: string): Promise<Message[]> {
    return [...(await this.thread(app, threadId)).messages];
  }

  async lastState(app: InstalledApp, threadId: string): Promise<unknown> {
    return (await this.thread(app, threadId)).state;
  }

  cancel(runId: string) {
    this.active.get(runId)?.abort();
  }

  cancelApp(appId: string) {
    for (const runId of this.activeByApp.get(appId) ?? []) this.cancel(runId);
  }

  private async persist(
    app: InstalledApp,
    threadId: string,
    role: "user" | "assistant",
    text: string,
    t: ThreadMemory,
  ) {
    if (!text || !app.transcriptsEnabled) return;
    const now = new Date().toISOString();
    const existing = await this.deps.store.getThread(threadId);
    await this.deps.store.putThread({
      id: threadId,
      appId: app.id,
      title:
        existing?.title ??
        (role === "user" ? text.slice(0, 60) : "Conversation"),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      lastState: t.state,
    });
    await this.deps.store.addMessage({
      threadId,
      appId: app.id,
      role,
      text,
      at: now,
    });
  }

  /** Builds the context entries for this run from granted scopes only. */
  async contextFor(app: InstalledApp): Promise<RunAgentInput["context"]> {
    // Only scopes the app declared, even if an older grant says otherwise.
    const declared = [
      ...app.descriptor.scopes.install,
      ...app.descriptor.scopes.runtime,
    ];
    const scopes = (await this.deps.grants.takeForDelivery(app.id)).filter(
      (s) => isContextScope(s) && isDeclared(declared, s),
    );
    const entries = buildContextEntries(scopes, await this.deps.getUserData());
    for (const e of entries) {
      await this.deps.store.appendAudit({
        appId: app.id,
        kind: "context-delivery",
        scope: e.description.replace(/^bf-context:/, ""),
        detail: "push (run)",
      });
    }
    return entries;
  }

  /**
   * What a service shows when it first opens. The person hasn't asked for
   * anything, so this carries none of their context, uses up no grant, leaves
   * nothing in the transcript or thread history, and can't ask them a question.
   */
  async *opening(
    app: InstalledApp,
    threadId: string,
    signal?: AbortSignal,
  ): AsyncGenerator<RelayEvent> {
    const { opening, openingTool } = app.descriptor.ui;
    if (!opening && !openingTool) return;
    yield* this.run(
      app,
      {
        threadId,
        messages: opening ? [{ role: "user", content: opening }] : [],
      },
      signal,
      true,
    );
  }

  async *run(
    app: InstalledApp,
    params: AgentRunParams,
    outerSignal?: AbortSignal,
    opening = false,
  ): AsyncGenerator<RelayEvent> {
    const threadId = params.threadId ?? newId("thread");
    const runId = newId("run");
    const maxRuns = this.deps.maxRunsPerApp ?? 2;
    const appRuns = this.activeByApp.get(app.id) ?? new Set<string>();
    if (this.activeThreads.has(threadId))
      throw new RelayBusyError("This thread already has a run in progress.");
    if (appRuns.size >= maxRuns)
      throw new RelayBusyError(
        "This app already has too many runs in progress.",
      );

    const controller = new AbortController();
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(this.deps.runTimeoutMs ?? 120_000),
      ...(outerSignal ? [outerSignal] : []),
    ]);
    this.active.set(runId, controller);
    appRuns.add(runId);
    this.activeByApp.set(app.id, appRuns);
    this.activeThreads.add(threadId);
    // Released before the terminal event is yielded: an app that starts its
    // next turn the moment it sees RUN_FINISHED must not find the thread busy.
    const release = () => {
      this.active.delete(runId);
      appRuns.delete(runId);
      this.activeThreads.delete(threadId);
    };
    let terminal: AgentEvent | undefined;

    try {
      const t = await this.thread(app, threadId);
      const sent: Message[] = [];
      for (const m of params.messages) {
        const msg = {
          id: newId("msg"),
          role: "user",
          content: m.content,
        } as Message;
        sent.push(msg);
        if (opening) continue;
        t.messages.push(msg);
        await this.persist(app, threadId, "user", m.content, t);
      }
      const input: RunAgentInput = {
        threadId,
        runId,
        protocolVersion: "1.0",
        messages: opening ? sent : [...t.messages],
        state: params.state ?? t.state ?? {},
        tools: (params.tools ?? []) as RunAgentInput["tools"],
        context: opening ? [] : await this.contextFor(app),
        forwardedProps: params.forwardedProps,
        resume: params.resume,
      };

      const source = opening
        ? this.openingSource(app, input, signal)
        : this.source(app, input, signal);
      const texts = new Map<string, string>();
      for await (const event of source) {
        if (event.type === EventType.TEXT_MESSAGE_START)
          texts.set(String(event.messageId), "");
        if (event.type === EventType.TEXT_MESSAGE_CONTENT) {
          const id = String(event.messageId);
          texts.set(id, (texts.get(id) ?? "") + String(event.delta ?? ""));
        }
        if (event.type === EventType.TEXT_MESSAGE_END) {
          const id = String(event.messageId);
          const text = texts.get(id) ?? "";
          if (!opening) {
            t.messages.push({
              id,
              role: "assistant",
              content: text,
            } as Message);
            await this.persist(app, threadId, "assistant", text, t);
          }
        }
        if (event.type === EventType.STATE_SNAPSHOT) t.state = event.snapshot;
        if (event.type === EventType.STATE_DELTA) {
          try {
            t.state = applyPatch(t.state ?? {}, event.delta as PatchOp[]);
          } catch (e) {
            terminal = {
              type: EventType.RUN_ERROR,
              message: `Bad state delta: ${(e as Error).message}`,
            };
            break;
          }
        }
        if (
          event.type === EventType.RUN_FINISHED ||
          event.type === EventType.RUN_ERROR
        ) {
          terminal =
            opening && event.type === EventType.RUN_FINISHED
              ? { ...event, outcome: { type: "success" } }
              : event;
          break;
        }
        yield { runId, threadId, event };
      }
      if (t.state !== undefined && app.transcriptsEnabled) {
        const stored = await this.deps.store.getThread(threadId);
        if (stored)
          await this.deps.store.putThread({ ...stored, lastState: t.state });
      }
    } catch (e) {
      terminal = signal.aborted
        ? {
            type: EventType.RUN_FINISHED,
            threadId,
            runId,
            outcome: { type: "cancelled" },
          }
        : {
            type: EventType.RUN_ERROR,
            message: e instanceof Error ? e.message : String(e),
          };
    } finally {
      release();
    }
    if (terminal) yield { runId, threadId, event: terminal };
  }

  private openingSource(
    app: InstalledApp,
    input: RunAgentInput,
    signal: AbortSignal,
  ): AsyncIterable<AgentEvent> {
    if (app.descriptor.transport.kind !== "mcp")
      return this.source(app, input, signal);
    const tool = app.descriptor.ui.openingTool;
    if (!tool || !this.deps.runOpeningTool)
      throw new Error("This app has no opening tool.");
    return this.deps.runOpeningTool(app, tool, input, signal);
  }

  private source(
    app: InstalledApp,
    input: RunAgentInput,
    signal: AbortSignal,
  ): AsyncIterable<AgentEvent> {
    const tr = app.descriptor.transport;
    if (tr.kind === "mcp") {
      if (!this.deps.runBrowserHosted)
        throw new Error("No app session runner for browser-hosted apps.");
      return this.deps.runBrowserHosted(app, input, signal);
    }
    const run = tr.kind === "a2a" ? runA2a : runAgui;
    const deps = this.deps;
    return (async function* () {
      const token = await deps.getToken(app);
      yield* run(tr.url, input, token, signal, deps.fetchImpl ?? fetch);
    })();
  }
}
