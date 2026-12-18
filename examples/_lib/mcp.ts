// Streamable HTTP for an MCP server, one transport per session (MCP TS SDK v2).

import {
  WebStandardStreamableHTTPServerTransport,
  type McpServer,
} from "@modelcontextprotocol/server";
import { cors } from "./http";

export function mcpHandler(makeServer: () => McpServer) {
  const sessions = new Map<string, WebStandardStreamableHTTPServerTransport>();
  return async (req: Request): Promise<Response> => {
    const id = req.headers.get("mcp-session-id");
    let transport = id ? sessions.get(id) : undefined;
    if (!transport) {
      const t: WebStandardStreamableHTTPServerTransport =
        new WebStandardStreamableHTTPServerTransport({
          sessionIdGenerator: () => crypto.randomUUID(),
          onsessioninitialized: (sid) => void sessions.set(sid, t),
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
