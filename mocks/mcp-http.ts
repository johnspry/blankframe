// Streamable HTTP plumbing for the mock MCP servers (MCP TS SDK v2).

import {
  WebStandardStreamableHTTPServerTransport,
  type McpServer,
} from "@modelcontextprotocol/server";
import { cors } from "./common";

const MAX_SESSIONS = 500;

export function mcpEndpoint(makeServer: () => McpServer) {
  const sessions = new Map<string, WebStandardStreamableHTTPServerTransport>();
  return async (req: Request): Promise<Response> => {
    const sid = req.headers.get("mcp-session-id");
    let transport = sid ? sessions.get(sid) : undefined;
    if (!transport) {
      const t: WebStandardStreamableHTTPServerTransport =
        new WebStandardStreamableHTTPServerTransport({
          sessionIdGenerator: () => crypto.randomUUID(),
          onsessioninitialized: (id) => {
            sessions.set(id, t);
            // Keep memory bounded on a public demo: drop the oldest sessions.
            while (sessions.size > MAX_SESSIONS)
              sessions.delete(sessions.keys().next().value!);
          },
        });
      await makeServer().connect(t);
      transport = t;
    }
    const res = await transport.handleRequest(req);
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(cors(req))) headers.set(k, v);
    return new Response(res.body, { status: res.status, headers });
  };
}
