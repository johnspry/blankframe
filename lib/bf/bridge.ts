// `bf` extensions to the MCP Apps bridge (spec §8.3). They are JSON-RPC
// methods on the same postMessage channel as MCP Apps, negotiated under
// `experimental.bf` in `ui/initialize` capabilities.

export const BF = {
  agentRun: "bf/agent/run",
  agentCancel: "bf/agent/cancel",
  agentEvent: "bf/agent/event",
  threadsList: "bf/agent/threads/list",
  threadsGet: "bf/agent/threads/get",
  audioStart: "bf/audio/start",
  audioStop: "bf/audio/stop",
  audioLevel: "bf/audio/level",
  audioTranscript: "bf/audio/transcript",
  audioOutput: "bf/audio/output",
  contextRequest: "bf/context/request",
  contextGet: "bf/context/get",
  appsOpen: "bf/apps/open",
  handoffOffer: "bf/handoff/offer",
  notify: "bf/notify",
  grantsChanged: "bf/notifications/grants-changed",
  /** A deep-link prompt from "open X and …" (spec §12.3); the app decides what to do. */
  intent: "bf/notifications/intent",
  /** What the user said to this service through BlankFrame's input bar. */
  input: "bf/notifications/input",
  /** A service moves, resizes or restyles the input bar. */
  inputConfigure: "bf/input/configure",
} as const;

/** Which `bf` features a host offers; an app checks before using each. */
export interface BfHostCapabilities {
  entry?: object;
  persistent?: object;
  /** BlankFrame draws the input bar; the service receives what the user sends it. */
  input?: object;
  agent?: object;
  audio?: { input: ("clip" | "stream")[] };
  context?: object;
  apps?: object;
  notify?: object;
}

export interface AgentRunParams {
  threadId?: string;
  /** New user messages to add to the thread for this run. */
  messages: { role: "user"; content: string }[];
  state?: unknown;
  /** App-defined frontend tools (AG-UI `Tool`). */
  tools?: { name: string; description: string; parameters?: unknown }[];
  resume?: {
    interruptId: string;
    status: "resolved" | "cancelled";
    payload?: unknown;
  }[];
  forwardedProps?: unknown;
}

export interface AgentRunResult {
  runId: string;
  threadId: string;
}

export interface AgentEventParams {
  runId: string;
  threadId: string;
  /** One AG-UI event, unchanged except for host-added context. */
  event: { type: string; [k: string]: unknown };
}

export interface ContextRequestParams {
  scopes: string[];
  reason?: string;
}

export interface ContextRequestResult {
  granted: string[];
  denied: string[];
}

export interface InputFile {
  name: string;
  type: string;
  size: number;
  /** The file's contents, as a data: URL. */
  dataUrl: string;
}

/** One message from the input bar, sent only after routing and, for files, the user's approval. */
export interface ServiceInput {
  text: string;
  files?: InputFile[];
}

export interface HandoffOfferParams {
  title: string;
  text: string;
  data?: unknown;
  /** Preferred target skill tags, e.g. ["calendar"]. */
  targetTags?: string[];
}

export interface NotifyParams {
  text: string;
  level?: "info" | "success" | "warning";
}

export interface AudioStartParams {
  mode?: "stream" | "clip";
  threadId?: string;
}
