// Browser-hosted app sessions (spec §6.1, §7.1). The app is an MCP server;
// the user's model drives its tools in a context of its own. The session
// never sees the BlankFrame assistant's conversation or private memory, only
// the User Context this app was granted.

import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/app-bridge";
import {
  generateText,
  jsonSchema,
  stepCountIs,
  tool,
  type ModelMessage,
  type ToolSet,
} from "ai";
import { contextAsSystemText } from "@/lib/bf/context";
import { createUserModel } from "./model/mock";
import {
  CUSTOM_MCP_APP,
  EventType,
  newId,
  textEvents,
  type AgentEvent,
  type RunAgentInput,
} from "./relay/events";
import type { InstalledApp } from "./store";

export interface McpTool {
  name: string;
  description?: string;
  inputSchema: Record<string, unknown>;
  annotations?: { readOnlyHint?: boolean };
  _meta?: Record<string, unknown> & {
    ui?: { resourceUri?: string; visibility?: string[] };
  };
}

export interface McpResource {
  uri: string;
  name: string;
  mimeType?: string;
  _meta?: Record<string, unknown> & { ui?: { entry?: boolean } };
}

function uiResourceOf(t: McpTool): string | undefined {
  return (
    t._meta?.ui?.resourceUri ??
    (t._meta?.["ui/resourceUri"] as string | undefined)
  );
}

/** App-only tools (visibility ["app"]) are hidden from the model (MCP Apps spec). */
export function modelVisibleTools(tools: McpTool[]): McpTool[] {
  return tools.filter((t) => {
    const v = t._meta?.ui?.visibility;
    return !v || v.includes("model");
  });
}

export class AppSession {
  private client?: Client;
  private tools: McpTool[] = [];
  private resources: McpResource[] = [];
  private modelContext: string[] = [];
  /** Listeners for tool results, e.g. a persistent Level 2 view (spec §8.3 bf/persistent). */
  private resultListeners = new Set<
    (r: {
      toolCallId: string;
      name: string;
      input: unknown;
      result: unknown;
    }) => void
  >();

  constructor(
    readonly app: InstalledApp,
    private modelId: string,
  ) {}

  private connecting?: Promise<void>;

  /** Connects once; concurrent callers share the same attempt. */
  connect(): Promise<void> {
    this.connecting ??= this.doConnect().catch((e) => {
      this.connecting = undefined;
      throw e;
    });
    return this.connecting;
  }

  private async doConnect(): Promise<void> {
    const client = new Client(
      { name: "blankframe", version: "0.1.0" },
      {
        capabilities: {
          extensions: {
            "io.modelcontextprotocol/ui": { mimeTypes: [RESOURCE_MIME_TYPE] },
          },
        },
      },
    );
    await client.connect(
      new StreamableHTTPClientTransport(
        new URL(this.app.descriptor.transport.url),
      ),
    );
    this.client = client;
    this.tools = (await client.listTools()).tools as unknown as McpTool[];
    try {
      this.resources = (await client.listResources())
        .resources as unknown as McpResource[];
    } catch {
      this.resources = [];
    }
  }

  get mcp(): Client {
    if (!this.client) throw new Error("App session is not connected.");
    return this.client;
  }

  listTools() {
    return this.tools;
  }

  /** The `bf/entry` resource: a UI resource marked `_meta.ui.entry: true`. */
  entryResource(): McpResource | undefined {
    const declared = this.app.descriptor.ui.entry;
    return (
      this.resources.find((r) => r._meta?.ui?.entry === true) ??
      (declared?.startsWith("ui://")
        ? this.resources.find((r) => r.uri === declared)
        : undefined)
    );
  }

  async readUiResource(
    uri: string,
  ): Promise<{ html: string; meta?: Record<string, unknown> }> {
    const res = await this.mcp.readResource({ uri });
    const c = res.contents[0] as {
      text?: string;
      mimeType?: string;
      _meta?: Record<string, unknown>;
    };
    if (!c?.text || !c.mimeType?.startsWith("text/html"))
      throw new Error("That UI resource isn't HTML.");
    return { html: c.text, meta: c._meta };
  }

  /** Called when the app's UI uses `tools/call` directly (MCP Apps). */
  async callTool(name: string, args: Record<string, unknown>) {
    const result = await this.mcp.callTool({ name, arguments: args });
    this.emitResult(newId("call"), name, args, result);
    return result;
  }

  onToolResult(
    fn: (r: {
      toolCallId: string;
      name: string;
      input: unknown;
      result: unknown;
    }) => void,
  ) {
    this.resultListeners.add(fn);
    return () => this.resultListeners.delete(fn);
  }

  private emitResult(
    toolCallId: string,
    name: string,
    input: unknown,
    result: unknown,
  ) {
    for (const fn of this.resultListeners)
      fn({ toolCallId, name, input, result });
  }

  /** `ui/update-model-context` from the app's view; replaces earlier context. */
  setModelContext(texts: string[]) {
    this.modelContext = texts;
  }

  private aiTools(): ToolSet {
    const set: ToolSet = {};
    for (const t of modelVisibleTools(this.tools)) {
      set[t.name] = tool({
        description: t.description ?? t.name,
        inputSchema: jsonSchema(
          t.inputSchema as Parameters<typeof jsonSchema>[0],
        ),
        execute: async (args: unknown) =>
          this.mcp.callTool({
            name: t.name,
            arguments: args as Record<string, unknown>,
          }),
      });
    }
    return set;
  }

  /** One run, as AG-UI events, so the relay and UI treat both modes alike. */
  async *run(
    input: RunAgentInput,
    signal: AbortSignal,
  ): AsyncGenerator<AgentEvent> {
    await this.connect();
    yield {
      type: EventType.RUN_STARTED,
      threadId: input.threadId,
      runId: input.runId,
    };
    const system = [
      `You are working inside the app "${this.app.descriptor.name}", using its tools for the user.`,
      contextAsSystemText(input.context),
      this.modelContext.length
        ? `The app's view reports:\n${this.modelContext.join("\n")}`
        : "",
    ]
      .filter(Boolean)
      .join("\n\n");
    const messages: ModelMessage[] = input.messages.map((m) => ({
      role: m.role === "user" ? "user" : "assistant",
      content: typeof m.content === "string" ? m.content : "",
    })) as ModelMessage[];

    const result = await generateText({
      model: createUserModel("app-session", this.modelId),
      system,
      messages,
      tools: this.aiTools(),
      stopWhen: stepCountIs(4),
      abortSignal: signal,
    });

    for (const step of result.steps) {
      for (const call of step.toolCalls) {
        yield {
          type: EventType.TOOL_CALL_START,
          toolCallId: call.toolCallId,
          toolCallName: call.toolName,
        };
        yield {
          type: EventType.TOOL_CALL_ARGS,
          toolCallId: call.toolCallId,
          delta: JSON.stringify(call.input),
        };
        yield { type: EventType.TOOL_CALL_END, toolCallId: call.toolCallId };
      }
      for (const r of step.toolResults) {
        yield {
          type: EventType.TOOL_CALL_RESULT,
          messageId: newId("msg"),
          toolCallId: r.toolCallId,
          content: JSON.stringify(r.output),
        };
        this.emitResult(r.toolCallId, r.toolName, r.input, r.output);
        yield* this.widgetFor(r.toolName, r.input, r.output);
      }
    }
    if (result.text) yield* textEvents(newId("msg"), result.text);
    yield {
      type: EventType.RUN_FINISHED,
      threadId: input.threadId,
      runId: input.runId,
      outcome: { type: "success" },
    };
  }

  /**
   * What the app shows when it first opens: one tool, called with no arguments
   * and without the person's model. The app must mark the tool read-only;
   * anything else is skipped.
   */
  async *runOpeningTool(
    name: string,
    input: RunAgentInput,
    signal: AbortSignal,
  ): AsyncGenerator<AgentEvent> {
    await this.connect();
    yield {
      type: EventType.RUN_STARTED,
      threadId: input.threadId,
      runId: input.runId,
    };
    if (
      this.tools.find((t) => t.name === name)?.annotations?.readOnlyHint ===
      true
    ) {
      const result = await this.mcp.callTool(
        { name, arguments: {} },
        { signal },
      );
      this.emitResult(newId("call"), name, {}, result);
      yield* this.widgetFor(name, {}, result);
    }
    yield {
      type: EventType.RUN_FINISHED,
      threadId: input.threadId,
      runId: input.runId,
      outcome: { type: "success" },
    };
  }

  /** A persistent entry view receives results itself; others get a widget. */
  private async *widgetFor(
    name: string,
    input: unknown,
    output: unknown,
  ): AsyncGenerator<AgentEvent> {
    const t = this.tools.find((x) => x.name === name);
    const uri = t && uiResourceOf(t);
    if (!uri || uri === this.entryResource()?.uri) return;
    const { html } = await this.readUiResource(uri);
    yield {
      type: EventType.CUSTOM,
      name: CUSTOM_MCP_APP,
      value: { uri, html, toolInput: input, toolResult: output, title: name },
    };
  }

  async close() {
    await this.client?.close();
    this.client = undefined;
    this.connecting = undefined;
  }
}
