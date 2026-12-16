// A2A v1.0 adapter (spec §7.1). JSON-RPC `SendStreamingMessage` over SSE;
// each result is a StreamResponse (`task` | `message` | `statusUpdate` |
// `artifactUpdate`), translated into AG-UI events. Task state
// TASK_STATE_INPUT_REQUIRED becomes an AG-UI interrupt whose id is the task
// id, so a resume knows which task to continue.

import { readSse } from "../sse";
import { TransportError } from "./agui";
import {
  A2UI_MIME,
  CUSTOM_A2UI,
  CUSTOM_MCP_APP,
  EventType,
  MCP_APP_MIME,
  RESUME_MIME,
  newId,
  textEvents,
  type AgentEvent,
  type RunAgentInput,
} from "./events";

interface A2aPart {
  text?: string;
  data?: unknown;
  url?: string;
  mediaType?: string;
  metadata?: Record<string, unknown>;
}

interface A2aMessage {
  messageId?: string;
  contextId?: string;
  taskId?: string;
  role?: string;
  parts?: A2aPart[];
  metadata?: Record<string, unknown>;
}

interface StreamResponse {
  task?: {
    id: string;
    contextId?: string;
    status?: { state?: string; message?: A2aMessage };
  };
  message?: A2aMessage;
  statusUpdate?: {
    taskId: string;
    contextId?: string;
    status?: { state?: string; message?: A2aMessage };
  };
  artifactUpdate?: {
    taskId: string;
    artifact?: { artifactId?: string; parts?: A2aPart[] };
  };
}

function lastUserText(input: RunAgentInput): string {
  for (let i = input.messages.length - 1; i >= 0; i--) {
    const m = input.messages[i];
    if (m.role === "user")
      return typeof m.content === "string" ? m.content : "";
  }
  return "";
}

/** Builds the A2A message for a run. A2A agents keep their own history per contextId. */
export function toA2aRequest(input: RunAgentInput, requestId: number) {
  const resume = input.resume?.[0];
  const parts: A2aPart[] = resume
    ? [{ data: resume, mediaType: RESUME_MIME }]
    : [{ text: lastUserText(input) }];
  const message: A2aMessage = {
    messageId: newId("msg"),
    contextId: input.threadId,
    role: "ROLE_USER",
    parts,
    // Granted User Context travels as message metadata (spec §10.3).
    metadata: input.context.length
      ? {
          "bf-context": input.context.map(
            (c) => JSON.parse(c.value) as unknown,
          ),
        }
      : undefined,
  };
  if (resume) message.taskId = resume.interruptId;
  return {
    jsonrpc: "2.0" as const,
    id: requestId,
    method: "SendStreamingMessage",
    params: { message },
  };
}

function partsToEvents(parts: A2aPart[] | undefined): AgentEvent[] {
  const out: AgentEvent[] = [];
  for (const p of parts ?? []) {
    if (typeof p.text === "string" && p.text) {
      out.push(...textEvents(newId("msg"), p.text));
    } else if (p.data !== undefined && p.mediaType === A2UI_MIME) {
      out.push({ type: EventType.CUSTOM, name: CUSTOM_A2UI, value: p.data });
    } else if (p.data !== undefined && p.mediaType === MCP_APP_MIME) {
      out.push({ type: EventType.CUSTOM, name: CUSTOM_MCP_APP, value: p.data });
    } else if (p.data !== undefined) {
      out.push({
        type: EventType.CUSTOM,
        name: "a2a.data",
        value: { mediaType: p.mediaType, data: p.data },
      });
    }
  }
  return out;
}

function textOf(m: A2aMessage | undefined): string {
  return (m?.parts ?? [])
    .map((p) => p.text ?? "")
    .filter(Boolean)
    .join("\n");
}

export async function* runA2a(
  url: string,
  input: RunAgentInput,
  token: string,
  signal: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): AsyncGenerator<AgentEvent> {
  const requestId = Math.floor(Math.random() * 1e9);
  const res = await fetchImpl(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
      "A2A-Version": "1.0",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(toA2aRequest(input, requestId)),
    signal,
  });
  if (!res.ok || !res.body)
    throw new TransportError(
      `The app's agent answered ${res.status}.`,
      res.status,
    );

  yield {
    type: EventType.RUN_STARTED,
    threadId: input.threadId,
    runId: input.runId,
  };
  let finished = false;
  for await (const msg of readSse(res.body, signal)) {
    let rpc: {
      id?: unknown;
      result?: StreamResponse;
      error?: { message?: string };
    };
    try {
      rpc = JSON.parse(msg.data);
    } catch {
      throw new TransportError(
        "The app's agent sent an event that isn't JSON.",
      );
    }
    if (rpc.id !== requestId)
      throw new TransportError("The app's agent answered a different request.");
    if (rpc.error) {
      yield {
        type: EventType.RUN_ERROR,
        message: rpc.error.message ?? "A2A error",
      };
      finished = true;
      break;
    }
    const r = rpc.result ?? {};
    if (r.message) yield* partsToEvents(r.message.parts);
    if (r.artifactUpdate)
      yield* partsToEvents(r.artifactUpdate.artifact?.parts);
    const status = r.statusUpdate?.status ?? r.task?.status;
    const taskId = r.statusUpdate?.taskId ?? r.task?.id;
    if (status?.message && status.state !== "TASK_STATE_INPUT_REQUIRED")
      yield* partsToEvents(status.message.parts);
    switch (status?.state) {
      case "TASK_STATE_INPUT_REQUIRED":
        yield {
          type: EventType.RUN_FINISHED,
          threadId: input.threadId,
          runId: input.runId,
          outcome: {
            type: "interrupt",
            interrupts: [
              {
                id: taskId,
                reason: "input-required",
                message: textOf(status.message),
              },
            ],
          },
        };
        finished = true;
        break;
      case "TASK_STATE_COMPLETED":
        yield {
          type: EventType.RUN_FINISHED,
          threadId: input.threadId,
          runId: input.runId,
          outcome: { type: "success" },
        };
        finished = true;
        break;
      case "TASK_STATE_CANCELED":
        yield {
          type: EventType.RUN_FINISHED,
          threadId: input.threadId,
          runId: input.runId,
          outcome: { type: "cancelled" },
        };
        finished = true;
        break;
      case "TASK_STATE_FAILED":
      case "TASK_STATE_REJECTED":
        yield {
          type: EventType.RUN_ERROR,
          message: textOf(status.message) || "The task failed.",
        };
        finished = true;
        break;
    }
    if (finished) break;
  }
  // A bare message reply (no task) ends the run when the stream closes.
  if (!finished) {
    yield {
      type: EventType.RUN_FINISHED,
      threadId: input.threadId,
      runId: input.runId,
      outcome: { type: "success" },
    };
  }
}
