// Host-side postMessage transport for the MCP Apps bridge. Unlike the SDK's
// PostMessageTransport (which posts with targetOrigin "*"), this one posts
// only to the app's origin and accepts messages only from that iframe's
// window and origin. Sandboxed srcdoc views have an opaque origin ("null"),
// so for them the window check is what binds the channel.

import type { JSONRPCMessage, Transport } from "@modelcontextprotocol/client";

export class OriginBoundTransport implements Transport {
  onmessage?: (message: JSONRPCMessage) => void;
  onclose?: () => void;
  onerror?: (error: Error) => void;
  private listener = (event: MessageEvent) => {
    if (event.source !== this.target) return;
    if (this.origin !== "null" && event.origin !== this.origin) return;
    const data = event.data as { jsonrpc?: unknown };
    if (typeof data !== "object" || data === null || data.jsonrpc !== "2.0") {
      this.onerror?.(new Error("Ignored a message that isn't JSON-RPC 2.0."));
      return;
    }
    this.onmessage?.(event.data as JSONRPCMessage);
  };

  /**
   * @param target the iframe's contentWindow
   * @param origin the app UI's origin, or "null" for an opaque-origin srcdoc view
   */
  constructor(
    private target: Window,
    private origin: string,
    private listenOn: Window = window,
  ) {}

  async start() {
    this.listenOn.addEventListener("message", this.listener);
  }

  async send(message: JSONRPCMessage) {
    this.target.postMessage(
      message,
      this.origin === "null" ? "*" : this.origin,
    );
  }

  async close() {
    this.listenOn.removeEventListener("message", this.listener);
    this.onclose?.();
  }
}
