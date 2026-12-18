// @blankframe/sdk (spec §8.3). A thin wrapper over the MCP Apps client
// SDK. It detects each `bf` feature the host offers and falls back when it
// doesn't, so the same Level 2 app runs fully in BlankFrame and as a
// plain fullscreen MCP App in other hosts.

import { App, type McpUiHostContext } from "@modelcontextprotocol/ext-apps";
import { z } from "zod";
import {
  BF,
  type BfHostCapabilities,
  type AgentEventParams,
  type AgentRunParams,
  type AgentRunResult,
  type ServiceInput,
} from "../../../lib/bf/bridge";
import type { InputBarConfig } from "../../../lib/bf/input-config";

export type {
  AgentEventParams,
  AgentRunParams,
  AgentRunResult,
  InputBarConfig,
  ServiceInput,
};

type Feature = keyof BfHostCapabilities;

export interface ConnectOptions {
  name: string;
  version: string;
  /** Used only when the host has no `bf/agent`: talk to the app's AG-UI agent directly. */
  fallback?: { aguiUrl: string; getToken?: () => Promise<string> };
  autoResize?: boolean;
}

type Listener<T> = (v: T) => void;

class Emitter<T> {
  private fns = new Set<Listener<T>>();
  get size() {
    return this.fns.size;
  }
  on(fn: Listener<T>) {
    this.fns.add(fn);
    return () => this.fns.delete(fn);
  }
  emit(v: T) {
    for (const fn of this.fns) fn(v);
  }
}

const anyParams = { params: z.any() };

export class BlankFrameClient {
  private events = new Emitter<AgentEventParams>();
  private intents = new Emitter<string>();
  private inputs = new Emitter<ServiceInput>();
  private grants = new Emitter<string[]>();
  private transcripts = new Emitter<{
    role: "user" | "assistant";
    text: string;
    final: boolean;
  }>();
  private hostContexts = new Emitter<McpUiHostContext>();
  private toolResults = new Emitter<unknown>();
  private bf: BfHostCapabilities = {};

  private constructor(
    readonly app: App,
    private opts: ConnectOptions,
  ) {}

  static async connect(opts: ConnectOptions): Promise<BlankFrameClient> {
    const app = new App(
      { name: opts.name, version: opts.version },
      { experimental: { bf: {} } },
      { autoResize: opts.autoResize ?? false },
    );
    const client = new BlankFrameClient(app, opts);
    // Handlers must exist before connect: the host may send right away.
    app.setNotificationHandler(BF.agentEvent, anyParams, (p) =>
      client.events.emit(p as AgentEventParams),
    );
    app.setNotificationHandler(BF.intent, anyParams, (p) =>
      client.intents.emit(String((p as { text?: unknown }).text ?? "")),
    );
    app.setNotificationHandler(BF.input, anyParams, (p) =>
      client.receiveInput(p as ServiceInput),
    );
    app.setNotificationHandler(BF.grantsChanged, anyParams, (p) =>
      client.grants.emit(
        ((p as { scopes?: string[] }).scopes ?? []) as string[],
      ),
    );
    app.setNotificationHandler(BF.audioTranscript, anyParams, (p) =>
      client.transcripts.emit(p as never),
    );
    app.onhostcontextchanged = (ctx) =>
      client.hostContexts.emit(ctx as McpUiHostContext);
    app.ontoolresult = (r) => client.toolResults.emit(r);
    await app.connect();
    const caps = app.getHostCapabilities() as
      | { experimental?: { bf?: BfHostCapabilities } }
      | undefined;
    client.bf = caps?.experimental?.bf ?? {};
    return client;
  }

  /** Whether the host offers a `bf` feature. */
  has(feature: Feature): boolean {
    return Boolean(this.bf[feature]);
  }

  get hostContext(): McpUiHostContext | undefined {
    return this.app.getHostContext();
  }

  onHostContext = (fn: Listener<McpUiHostContext>) => this.hostContexts.on(fn);
  onIntent = (fn: Listener<string>) => this.intents.on(fn);
  /** Sent before anything subscribed: held, then delivered to the first subscriber. */
  private heldInput: ServiceInput[] = [];
  private receiveInput(input: ServiceInput) {
    if (this.inputs.size) this.inputs.emit(input);
    else this.heldInput.push(input);
  }

  // ---- the input bar --------------------------------------------------------
  input = {
    /** What the user sends this service through BlankFrame's input bar. */
    onInput: (fn: Listener<ServiceInput>) => {
      const off = this.inputs.on(fn);
      for (const input of this.heldInput.splice(0)) fn(input);
      return off;
    },
    /** Moves, resizes or restyles the bar. It can't be hidden. */
    configure: async (config: InputBarConfig) => {
      if (this.has("input"))
        await this.app.request(
          { method: BF.inputConfigure, params: config as never },
          z.any(),
        );
    },
  };

  onGrantsChanged = (fn: Listener<string[]>) => this.grants.on(fn);
  onToolResult = (fn: Listener<unknown>) => this.toolResults.on(fn);

  // ---- agent ---------------------------------------------------------------
  agent = {
    run: async (params: AgentRunParams): Promise<AgentRunResult> => {
      if (this.has("agent")) {
        return (await this.app.request(
          { method: BF.agentRun, params: params as never },
          z.any(),
        )) as AgentRunResult;
      }
      return this.runDirect(params);
    },
    cancel: async (runId: string) => {
      if (this.has("agent"))
        await this.app.request(
          { method: BF.agentCancel, params: { runId } },
          z.any(),
        );
    },
    onEvent: (fn: Listener<AgentEventParams>) => this.events.on(fn),
    threads: async () =>
      this.has("agent")
        ? (
            (await this.app.request(
              { method: BF.threadsList, params: {} },
              z.any(),
            )) as { threads: unknown[] }
          ).threads
        : [],
  };

  /** Fallback (no `bf/agent`): AG-UI straight to the app's own agent. History is the app's job here. */
  private directThreads = new Map<
    string,
    { id: string; role: string; content: string }[]
  >();
  private async runDirect(params: AgentRunParams): Promise<AgentRunResult> {
    const fb = this.opts.fallback;
    if (!fb)
      throw new Error(
        "This host can't reach the app's agent, and no fallback was configured.",
      );
    const threadId = params.threadId ?? `thread_${crypto.randomUUID()}`;
    const runId = `run_${crypto.randomUUID()}`;
    const history = this.directThreads.get(threadId) ?? [];
    for (const m of params.messages)
      history.push({
        id: crypto.randomUUID(),
        role: "user",
        content: m.content,
      });
    this.directThreads.set(threadId, history);
    const token = (await fb.getToken?.()) ?? "";
    const res = await fetch(fb.aguiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        threadId,
        runId,
        messages: history,
        tools: params.tools ?? [],
        context: [],
        state: params.state ?? {},
        resume: params.resume,
      }),
    });
    void (async () => {
      const reader = res
        .body!.pipeThrough(
          new TextDecoderStream() as unknown as ReadableWritablePair<
            string,
            Uint8Array
          >,
        )
        .getReader();
      let buf = "";
      let text = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += value;
        let i: number;
        while ((i = buf.indexOf("\n\n")) !== -1) {
          const chunk = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const data = chunk
            .split("\n")
            .filter((l) => l.startsWith("data:"))
            .map((l) => l.slice(5).trim())
            .join("\n");
          if (!data) continue;
          const event = JSON.parse(data);
          if (event.type === "TEXT_MESSAGE_CONTENT") text += event.delta ?? "";
          if (event.type === "TEXT_MESSAGE_END") {
            history.push({
              id: crypto.randomUUID(),
              role: "assistant",
              content: text,
            });
            text = "";
          }
          this.events.emit({ runId, threadId, event });
        }
      }
    })();
    return { runId, threadId };
  }

  // ---- context -------------------------------------------------------------
  context = {
    /** Asks for scopes; the host shows its own consent prompt. */
    request: async (scopes: string[], reason?: string) => {
      if (!this.has("context"))
        return { granted: [] as string[], denied: scopes };
      return (await this.app.request(
        { method: BF.contextRequest, params: { scopes, reason } },
        z.any(),
      )) as { granted: string[]; denied: string[] };
    },
    get: async () => {
      if (!this.has("context")) return [];
      return (
        (await this.app.request(
          { method: BF.contextGet, params: {} },
          z.any(),
        )) as { context: unknown[] }
      ).context;
    },
  };

  // ---- audio ---------------------------------------------------------------
  audio = {
    supported: () => this.has("audio"),
    start: async (threadId?: string) => {
      if (!this.has("audio"))
        return { ok: false, error: "This host doesn't provide audio." };
      return (await this.app.request(
        { method: BF.audioStart, params: { threadId } },
        z.any(),
      )) as { ok: boolean; error?: string; threadId?: string };
    },
    stop: async () => {
      if (this.has("audio"))
        await this.app.request({ method: BF.audioStop, params: {} }, z.any());
    },
    onTranscript: (
      fn: Listener<{
        role: "user" | "assistant";
        text: string;
        final: boolean;
      }>,
    ) => this.transcripts.on(fn),
  };

  // ---- display, apps, notify -----------------------------------------------
  /**
   * Asks other MCP Apps hosts for the whole viewport. BlankFrame doesn't need
   * this: every service already fills the screen, under the frame's own controls.
   */
  async requestImmersive() {
    try {
      return await this.app.requestDisplayMode({ mode: "fullscreen" });
    } catch {
      return undefined;
    }
  }

  async openApp(name: string) {
    if (!this.has("apps")) return { ok: false };
    return (await this.app.request(
      { method: BF.appsOpen, params: { app: name } },
      z.any(),
    )) as { ok: boolean };
  }

  async offerHandoff(params: {
    title: string;
    text: string;
    data?: unknown;
    targetTags?: string[];
  }) {
    if (!this.has("apps")) return { started: false };
    return (await this.app.request(
      { method: BF.handoffOffer, params },
      z.any(),
    )) as { started: boolean };
  }

  async notify(text: string, level: "info" | "success" | "warning" = "info") {
    if (this.has("notify"))
      await this.app.request(
        { method: BF.notify, params: { text, level } },
        z.any(),
      );
  }

  /** Standard MCP Apps: post a user message into the conversation. */
  sendMessage(text: string) {
    return this.app.sendMessage({
      role: "user",
      content: [{ type: "text", text }],
    });
  }

  callTool(name: string, args: Record<string, unknown> = {}) {
    return this.app.callServerTool({ name, arguments: args });
  }
}

export const connect = BlankFrameClient.connect;
