// Host side of the MCP Apps bridge plus `bf` extensions (spec §8). One
// AppBridge per app view. Standard MCP Apps requests behave per the MCP Apps
// spec; `bf/*` requests are the extensions, advertised under
// `experimental.bf` so any app can detect them.

import {
  AppBridge,
  type McpUiHostContext,
} from "@modelcontextprotocol/ext-apps/app-bridge";
import { z } from "zod";
import {
  BF,
  type BfHostCapabilities,
  type ServiceInput,
} from "@/lib/bf/bridge";
import type { Host, ViewHandle } from "./host";
import { OriginBoundTransport } from "./origin-transport";
import type { RelayEvent } from "./relay/relay";

export interface ViewOptions {
  appId: string;
  iframe: HTMLIFrameElement;
  /** The view's origin, or "null" for a sandboxed srcdoc MCP App view. */
  origin: string;
  /** "entry": the app's main Level 2 view. "widget": a Level 1 tool-result view. */
  kind: "entry" | "widget";
  /** Widget views: the tool call they render. */
  toolInput?: Record<string, unknown>;
  toolResult?: unknown;
  onSize?: (size: { width?: number; height?: number }) => void;
}

const anyParams = { params: z.any() };

function bfCapabilities(host: Host, appId: string): BfHostCapabilities {
  const app = host.app(appId)!;
  return {
    entry: {},
    persistent: {},
    input: {},
    agent: {},
    context: {},
    apps: {},
    notify: {},
    ...(app.descriptor.audio?.input?.includes("stream")
      ? { audio: { input: ["stream"] } }
      : {}),
  };
}

export async function connectView(
  host: Host,
  opts: ViewOptions,
): Promise<() => Promise<void>> {
  const app = host.app(opts.appId);
  if (!app) throw new Error("App not installed");
  const browserHosted = app.descriptor.mode === "browser-hosted";
  const session = browserHosted ? host.session(app) : undefined;
  if (session) await session.connect();

  const bridge = new AppBridge(
    null,
    { name: "BlankFrame", version: "0.1.0" },
    {
      openLinks: {},
      logging: {},
      updateModelContext: { text: {} },
      message: { text: {} },
      ...(browserHosted ? { serverTools: {}, serverResources: {} } : {}),
      experimental: { bf: bfCapabilities(host, opts.appId) },
    } as ConstructorParameters<typeof AppBridge>[2],
    { hostContext: host.hostContext(opts.appId) as McpUiHostContext },
  );

  const runs = new Map<string, AbortController>();

  // --- standard MCP Apps requests -------------------------------------------
  bridge.onopenlink = async ({ url }) => {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:")
      return { isError: true };
    // The frame shows the destination; the link opens in a new tab, outside the app.
    window.open(u.toString(), "_blank", "noopener,noreferrer");
    host.notify(`Opened ${u.host} in a new tab.`, "info", opts.appId);
    return {};
  };
  // Every service already has the whole screen, under the frame's own controls.
  bridge.onrequestdisplaymode = async () => ({ mode: "inline" });
  bridge.onsizechange = (size) => opts.onSize?.(size);
  bridge.onupdatemodelcontext = async (params) => {
    const texts = (params.content ?? []).flatMap((c) =>
      c.type === "text" ? [c.text] : [],
    );
    if (params.structuredContent)
      texts.push(JSON.stringify(params.structuredContent));
    session?.setModelContext(texts);
    return {};
  };
  bridge.onmessage = async (params) => {
    // `ui/message`: the view adds a user message to the app's conversation.
    const text = (params.content ?? [])
      .map((c) => (c.type === "text" ? c.text : ""))
      .join("\n")
      .trim();
    if (!text) return { isError: true };
    void (async () => {
      for await (const ev of host.runAgent(opts.appId, {
        messages: [{ role: "user", content: text }],
      })) {
        await bridge.notification({ method: BF.agentEvent, params: { ...ev } });
      }
    })();
    return {};
  };
  if (session) {
    bridge.oncalltool = async (params) =>
      session.callTool(
        params.name,
        (params.arguments ?? {}) as Record<string, unknown>,
      ) as never;
    bridge.onreadresource = async (params) =>
      session.mcp.readResource(params) as never;
    bridge.onlistresources = async (params) =>
      session.mcp.listResources(params) as never;
  }

  // --- bf extensions --------------------------------------------------------
  bridge.setRequestHandler(BF.agentRun, anyParams, async (params) => {
    const controller = new AbortController();
    const iterator = host.runAgent(opts.appId, params, controller.signal);
    // Pull the first event to learn the run/thread ids, then stream the rest.
    const first = await iterator.next();
    const firstEvent = first.value as RelayEvent | undefined;
    if (!firstEvent) return { runId: "", threadId: "" };
    runs.set(firstEvent.runId, controller);
    void (async () => {
      await bridge.notification({
        method: BF.agentEvent,
        params: { ...firstEvent },
      });
      for await (const ev of { [Symbol.asyncIterator]: () => iterator }) {
        await bridge.notification({ method: BF.agentEvent, params: { ...ev } });
      }
      runs.delete(firstEvent.runId);
    })();
    return { runId: firstEvent.runId, threadId: firstEvent.threadId };
  });
  bridge.setRequestHandler(BF.agentCancel, anyParams, async ({ runId }) => {
    runs.get(runId)?.abort();
    host.relay.cancel(runId);
    return {};
  });
  bridge.setRequestHandler(BF.threadsList, anyParams, async () => ({
    threads: await host.store.listThreads(opts.appId),
  }));
  bridge.setRequestHandler(BF.threadsGet, anyParams, async ({ threadId }) => {
    const thread = await host.store.getThread(threadId);
    // Only the app's own threads, ever.
    if (!thread || thread.appId !== opts.appId)
      return { thread: null, messages: [] };
    return { thread, messages: await host.store.listMessages(threadId) };
  });
  bridge.setRequestHandler(
    BF.contextRequest,
    anyParams,
    async ({ scopes, reason }) => {
      const list = Array.isArray(scopes)
        ? scopes.filter((s: unknown): s is string => typeof s === "string")
        : [];
      return host.requestConsent(
        opts.appId,
        list,
        typeof reason === "string" ? reason : undefined,
      );
    },
  );
  bridge.setRequestHandler(BF.contextGet, anyParams, async () => ({
    context: await host.contextForView(opts.appId),
  }));
  bridge.setRequestHandler(BF.audioStart, anyParams, async ({ threadId }) => {
    try {
      return { ok: true, ...(await host.startAudio(opts.appId, threadId)) };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  });
  bridge.setRequestHandler(BF.audioStop, anyParams, async () => {
    if (host.getState().mic?.appId === opts.appId) await host.stopAudio("app");
    return {};
  });
  bridge.setRequestHandler(BF.appsOpen, anyParams, async ({ app: name }) => {
    const target = typeof name === "string" ? host.findApp(name) : undefined;
    if (!target) return { ok: false };
    // Opening another app always needs the user's say-so unless apps.open is granted.
    if (!(await host.grants.has(opts.appId, "apps.open"))) {
      const { granted } = await host.requestConsent(opts.appId, ["apps.open"]);
      if (!granted.length) return { ok: false };
    }
    await host.openApp(target.id);
    return { ok: true };
  });
  bridge.setRequestHandler(BF.handoffOffer, anyParams, async (params) => ({
    started: await host.offerHandoff(opts.appId, {
      title: String(params.title ?? "Untitled"),
      text: String(params.text ?? ""),
      data: params.data,
      targetTags: Array.isArray(params.targetTags)
        ? params.targetTags
        : undefined,
    }),
  }));
  bridge.setRequestHandler(BF.inputConfigure, anyParams, async (params) => {
    // Only the service's main view speaks for it, not a card inside a chat.
    if (opts.kind === "entry") host.configureInput(opts.appId, params);
    return {};
  });
  bridge.setRequestHandler(BF.notify, anyParams, async ({ text, level }) => {
    host.notify(
      String(text).slice(0, 200),
      level === "success" || level === "warning" ? level : "info",
      opts.appId,
    );
    return {};
  });

  // Input sent before the page is listening waits until it is.
  let viewReady = false;
  const waitingInput: ServiceInput[] = [];
  const sendInput = (input: ServiceInput) =>
    void bridge.notification({ method: BF.input, params: { ...input } });

  const handle: ViewHandle = {
    appId: opts.appId,
    kind: opts.kind,
    input: (input) =>
      viewReady ? sendInput(input) : void waitingInput.push(input),
    hostContextChanged: () =>
      void bridge.sendHostContextChange(
        host.hostContext(opts.appId) as McpUiHostContext,
      ),
    grantsChanged: (scopes) =>
      void bridge.notification({
        method: BF.grantsChanged,
        params: { scopes },
      }),
    intent: (text) =>
      void bridge
        .notification({ method: BF.intent, params: { text } })
        .then(() => host.takeIntent(opts.appId)),
    audioTranscript: (t) =>
      void bridge.notification({ method: BF.audioTranscript, params: t }),
  };
  const detach = host.attachView(handle);

  // bf/persistent: later tool results for this server reach the live entry view.
  const offResults =
    session && opts.kind === "entry"
      ? session.onToolResult((r) => {
          void bridge.sendToolInput({
            arguments: (r.input ?? {}) as Record<string, unknown>,
          });
          void bridge.sendToolResult(
            r.result as Parameters<typeof bridge.sendToolResult>[0],
          );
        })
      : undefined;

  bridge.oninitialized = () => {
    viewReady = true;
    for (const input of waitingInput.splice(0)) sendInput(input);
    if (opts.kind === "widget") {
      if (opts.toolInput)
        void bridge.sendToolInput({ arguments: opts.toolInput });
      if (opts.toolResult)
        void bridge.sendToolResult(
          opts.toolResult as Parameters<typeof bridge.sendToolResult>[0],
        );
    }
    const intent = host.takeIntent(opts.appId);
    if (intent && opts.kind === "entry")
      void bridge.notification({ method: BF.intent, params: { text: intent } });
  };

  const win = opts.iframe.contentWindow;
  if (!win) throw new Error("The app's frame has no window.");
  await bridge.connect(new OriginBoundTransport(win, opts.origin));

  return async () => {
    offResults?.();
    detach();
    for (const c of runs.values()) c.abort();
    // Tell the view it's going away, but never wait long: a view that never
    // loaded (or hangs) must not keep this bridge listening.
    let initialized = false;
    try {
      initialized = Boolean(bridge.getAppCapabilities());
    } catch {
      /* not initialized */
    }
    if (initialized) {
      await Promise.race([
        bridge.teardownResource({}).catch(() => {}),
        new Promise((r) => setTimeout(r, 500)),
      ]);
    }
    await bridge.close();
  };
}
