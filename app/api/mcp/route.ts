import { publicOrigin } from "@/lib/server/public-origin";
// The docs as a Streamable HTTP MCP server. Public and read-only, like
// /api/docs. Stateless: each request gets its own server and transport, so
// there are no sessions to keep.

import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/server";
import { makeDocsServer } from "@/components/docs/ai-mcp";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, accept, mcp-protocol-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export async function POST(req: Request) {
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await makeDocsServer(publicOrigin(req)).connect(transport);
  const res = await transport.handleRequest(req);
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
  return new Response(res.body, { status: res.status, headers });
}

/** There's nothing to stream and no session to end, so only POST is served. */
function methodNotAllowed() {
  return new Response(null, {
    status: 405,
    headers: { ...CORS, Allow: "POST, OPTIONS" },
  });
}
export { methodNotAllowed as GET, methodNotAllowed as DELETE };

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
