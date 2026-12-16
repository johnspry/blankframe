// Server-Sent Events reader for fetch() responses (AG-UI and A2A streams).

export interface SseMessage {
  event?: string;
  data: string;
  id?: string;
}

export async function* readSse(
  body: ReadableStream<Uint8Array>,
  signal?: AbortSignal,
): AsyncGenerator<SseMessage> {
  const reader = body
    .pipeThrough(
      new TextDecoderStream() as unknown as ReadableWritablePair<
        string,
        Uint8Array
      >,
    )
    .getReader();
  let buffer = "";
  let current: { event?: string; data: string[]; id?: string } = { data: [] };
  const onAbort = () => reader.cancel().catch(() => {});
  signal?.addEventListener("abort", onAbort, { once: true });
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      let nl: number;
      while ((nl = buffer.search(/\r?\n/)) !== -1) {
        const line = buffer.slice(0, nl);
        buffer = buffer.slice(nl + (buffer[nl] === "\r" ? 2 : 1));
        if (line === "") {
          if (current.data.length)
            yield {
              event: current.event,
              data: current.data.join("\n"),
              id: current.id,
            };
          current = { data: [] };
          continue;
        }
        if (line.startsWith(":")) continue;
        const idx = line.indexOf(":");
        const field = idx === -1 ? line : line.slice(0, idx);
        const val = idx === -1 ? "" : line.slice(idx + 1).replace(/^ /, "");
        if (field === "data") current.data.push(val);
        else if (field === "event") current.event = val;
        else if (field === "id") current.id = val;
      }
    }
    if (current.data.length)
      yield {
        event: current.event,
        data: current.data.join("\n"),
        id: current.id,
      };
  } finally {
    signal?.removeEventListener("abort", onAbort);
    reader.releaseLock();
  }
}
