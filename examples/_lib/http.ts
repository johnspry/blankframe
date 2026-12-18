// Small helpers so the examples can focus on the protocol. In your own app,
// use your framework's equivalents (Express, Hono, Next.js route handlers…).

import http from "node:http";
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";

/** BlankFrame's origin. Tokens are issued by it, and your CSP must let it frame you. */
export const BROWSER_ORIGIN =
  process.env.BF_HOST_ORIGIN ?? "http://localhost:3000";

/** Serves a Fetch-style handler on a port: `(Request) => Response`. */
export function serve(
  port: number,
  handler: (req: Request) => Promise<Response> | Response,
) {
  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers))
      if (typeof v === "string") headers.set(k, v);
    const request = new Request(`http://localhost:${port}${req.url}`, {
      method: req.method,
      headers,
      body:
        req.method === "GET" || req.method === "HEAD"
          ? undefined
          : Buffer.concat(chunks),
    });
    try {
      const response = await handler(request);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      if (response.body)
        for await (const chunk of response.body) res.write(chunk);
      res.end();
    } catch (e) {
      console.error(e);
      res.writeHead(500).end();
    }
  });
  server.on("error", (e: NodeJS.ErrnoException) => {
    if (e.code !== "EADDRINUSE") throw e;
    console.error(
      `Port ${port} is already in use. Are the examples already running in another terminal?`,
    );
    process.exit(1);
  });
  server.listen(port, () => console.log(`http://localhost:${port}`));
  return server;
}

// #region cors
/** Cards are public; agent endpoints answer only BlankFrame. */
export function cors(req: Request, isPublic = false): Record<string, string> {
  const origin = req.headers.get("origin");
  if (!isPublic && origin !== BROWSER_ORIGIN) return {};
  return {
    "Access-Control-Allow-Origin": isPublic ? "*" : BROWSER_ORIGIN,
    "Access-Control-Allow-Headers":
      "content-type, authorization, accept, mcp-session-id, mcp-protocol-version, last-event-id",
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Expose-Headers": "mcp-session-id, mcp-protocol-version",
    Vary: "Origin",
  };
}
// #endregion cors

/**
 * What a person sees if they open an agent's address in an ordinary tab.
 * The app itself lives in BlankFrame, which installs it from its card.
 */
export function aboutPage(name: string, port: number, guide: string) {
  const address = `localhost:${port}`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${name}</title>
<style>body{font-family:system-ui;max-width:36rem;margin:4rem auto;padding:0 1rem;line-height:1.6;color:#222}code{background:#eee;padding:.1em .3em;border-radius:4px}</style></head>
<body><h1>${name}</h1>
<p>This is a BlankFrame app. It has no page of its own: BlankFrame talks to it and draws the chat.</p>
<p><a href="${BROWSER_ORIGIN}/demo?install=${encodeURIComponent(address)}">Add it to BlankFrame</a>, or type <code>${address}</code> into BlankFrame's input bar.</p>
<p>How it works: <a href="${BROWSER_ORIGIN}/docs/${guide}">the guide</a>.</p></body></html>`;
  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

export function json(
  req: Request,
  body: unknown,
  { status = 200, isPublic = false } = {},
) {
  return Response.json(body, { status, headers: cors(req, isPublic) });
}

export function preflight(req: Request): Response | undefined {
  if (req.method !== "OPTIONS") return undefined;
  return new Response(null, {
    status: 204,
    headers: cors(req, new URL(req.url).pathname.startsWith("/.well-known")),
  });
}

// #region sse
/** Streams AG-UI events as server-sent events. */
export function sse(req: Request, events: AsyncIterable<object>) {
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    async start(controller) {
      for await (const e of events)
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(e)}\n\n`));
      controller.close();
    },
  });
  return new Response(body, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      ...cors(req),
    },
  });
}
// #endregion sse

// #region verify
const jwks = createRemoteJWKSet(new URL(`${BROWSER_ORIGIN}/api/oidc/jwks`));

/**
 * Checks BlankFrame's token. `aud` must be your own origin: a token
 * issued for another app must never work on yours.
 */
export async function verifyToken(
  token: string,
  myOrigin: string,
): Promise<JWTPayload> {
  const { payload } = await jwtVerify(token, jwks, {
    issuer: BROWSER_ORIGIN,
    audience: myOrigin,
  });
  return payload; // payload.sub identifies the user (or the install) for your app only
}

export async function verifyRequest(
  req: Request,
  myOrigin: string,
): Promise<JWTPayload | undefined> {
  const auth = req.headers.get("authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return undefined;
  try {
    return await verifyToken(auth.slice(7), myOrigin);
  } catch {
    return undefined;
  }
}
// #endregion verify

// #region context
type Envelope = {
  scope: string;
  claims?: Record<string, string>;
  items?: { text: string }[];
};

/** Reads the `bf-context:*` entries the user has chosen to share with you. */
export function readContext(
  context: { description: string; value: string }[] = [],
) {
  const out: Record<string, Envelope> = {};
  for (const c of context) {
    if (c.description.startsWith("bf-context:"))
      out[c.description.slice("bf-context:".length)] = JSON.parse(c.value);
  }
  return out;
}
// #endregion context

/** Splits text into word-sized chunks, for a streaming feel. */
export async function* words(messageId: string, text: string) {
  yield { type: "TEXT_MESSAGE_START", messageId, role: "assistant" };
  for (const w of text.split(/(?<= )/)) {
    yield { type: "TEXT_MESSAGE_CONTENT", messageId, delta: w };
    await new Promise((r) => setTimeout(r, 10));
  }
  yield { type: "TEXT_MESSAGE_END", messageId };
}

export function lastUserText(messages: { role: string; content?: unknown }[]) {
  const m = [...messages].reverse().find((x) => x.role === "user");
  return typeof m?.content === "string" ? m.content : "";
}
