// The relay's internal event model is AG-UI 1.0 (spec §7.3). Adapters for
// other transports translate into it.

import { EventType, type Interrupt, type RunAgentInput } from "@ag-ui/core";

export { EventType };
export type { Interrupt, RunAgentInput };

export interface AgentEvent {
  type: EventType | string;
  [k: string]: unknown;
}

/** MIME types for UI payloads carried in A2A data parts. */
export const A2UI_MIME = "application/json+a2ui";
export const MCP_APP_MIME = "text/html;profile=mcp-app";
export const RESUME_MIME = "application/vnd.blankframe.resume+json";

/** CUSTOM event names the default UI understands (spec §6.2, Level 1). */
export const CUSTOM_A2UI = "a2ui";
export const CUSTOM_MCP_APP = "mcp-app";

export interface McpAppPayload {
  uri: string;
  html: string;
  toolInput?: Record<string, unknown>;
  toolResult?: unknown;
  title?: string;
}

export function isAgentEvent(v: unknown): v is AgentEvent {
  return (
    typeof v === "object" &&
    v !== null &&
    typeof (v as { type?: unknown }).type === "string"
  );
}

let counter = 0;
export function newId(prefix: string): string {
  counter += 1;
  const rand =
    globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
  return `${prefix}_${rand.slice(0, 8)}${counter}`;
}

/** Turns a whole text into the start/content/end triple. */
export function textEvents(messageId: string, text: string): AgentEvent[] {
  return [
    { type: EventType.TEXT_MESSAGE_START, messageId, role: "assistant" },
    { type: EventType.TEXT_MESSAGE_CONTENT, messageId, delta: text },
    { type: EventType.TEXT_MESSAGE_END, messageId },
  ];
}
