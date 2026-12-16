// AG-UI adapter (spec §7.1): POST RunAgentInput, read SSE events.

import { readSse } from "../sse";
import { isAgentEvent, type AgentEvent, type RunAgentInput } from "./events";

export class TransportError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

export async function* runAgui(
  url: string,
  input: RunAgentInput,
  token: string,
  signal: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): AsyncGenerator<AgentEvent> {
  const res = await fetchImpl(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(input),
    signal,
  });
  if (!res.ok || !res.body)
    throw new TransportError(
      `The app's agent answered ${res.status}.`,
      res.status,
    );
  for await (const msg of readSse(res.body, signal)) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(msg.data);
    } catch {
      throw new TransportError(
        "The app's agent sent an event that isn't JSON.",
      );
    }
    if (!isAgentEvent(parsed))
      throw new TransportError("The app's agent sent an event with no type.");
    yield parsed;
  }
}
