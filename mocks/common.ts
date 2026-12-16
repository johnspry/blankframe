// Shared helpers for the mock apps. Each mock is a separate origin (its own
// port), as a real third-party app would be.

import http from "node:http";
import path from "node:path";
import { build } from "esbuild";
import {
  CompactSign,
  createRemoteJWKSet,
  exportJWK,
  generateKeyPair,
  jwtVerify,
  type JWTPayload,
} from "jose";
import { canonicalJson } from "../lib/bf/card-signature";

export const HOST_ORIGIN =
  process.env.BF_HOST_ORIGIN ?? "http://localhost:3000";

/**
 * Where a mock app is reached from the browser. Locally that's localhost:port. On the
 * hosted demo, BF_PUBLIC_HOST names the public host, and each app keeps its own port
 * there, so every app is still its own origin (spec §18).
 */
export function originFor(port: number): string {
  const host = process.env.BF_PUBLIC_HOST;
  return host ? `https://${host}:${port}` : `http://localhost:${port}`;
}

/** The WebSocket form of originFor. */
export function wsOriginFor(port: number): string {
  return originFor(port).replace(/^http/, "ws");
}
const ROOT = path.resolve(import.meta.dirname, "..");

export type Handler = (req: Request) => Promise<Response> | Response;

export function serve(port: number, handler: Handler): Promise<http.Server> {
  const server = http.createServer(async (req, res) => {
    try {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const body = chunks.length ? Buffer.concat(chunks) : undefined;
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers))
        if (typeof v === "string") headers.set(k, v);
      const request = new Request(`http://localhost:${port}${req.url}`, {
        method: req.method,
        headers,
        body: req.method === "GET" || req.method === "HEAD" ? undefined : body,
      });
      const response = await handler(request);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      if (response.body) {
        const reader = response.body.getReader();
        req.on("close", () => void reader.cancel().catch(() => {}));
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          res.write(value);
        }
      }
      res.end();
    } catch (e) {
      console.error(`[mock :${port}]`, e);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}

/** CORS for the host origin only (agent endpoints), or anyone (public cards). */
export function cors(
  req: Request,
  publicResource = false,
): Record<string, string> {
  const origin = req.headers.get("origin");
  const allow = publicResource
    ? "*"
    : origin === HOST_ORIGIN
      ? HOST_ORIGIN
      : "";
  if (!allow) return {};
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers":
      "content-type, authorization, accept, a2a-version, mcp-session-id, mcp-protocol-version, last-event-id",
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Expose-Headers": "mcp-session-id, mcp-protocol-version",
    Vary: "Origin",
  };
}

export function preflight(
  req: Request,
  publicResource = false,
): Response | undefined {
  if (req.method !== "OPTIONS") return undefined;
  return new Response(null, {
    status: 204,
    headers: cors(req, publicResource),
  });
}

export function json(
  req: Request,
  body: unknown,
  status = 200,
  publicResource = false,
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...cors(req, publicResource),
    },
  });
}

export function sse(req: Request, events: AsyncIterable<unknown>): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const e of events)
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(e)}\n\n`));
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      ...cors(req),
    },
  });
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const jwks = createRemoteJWKSet(new URL(`${HOST_ORIGIN}/api/oidc/jwks`));

/** Verifies a BlankFrame token against the host's published keys (spec §10.1). */
export async function verifyHostToken(
  req: Request,
  appOrigin: string,
): Promise<JWTPayload> {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  return verifyHostTokenString(token, appOrigin);
}

export async function verifyHostTokenString(
  token: string,
  appOrigin: string,
): Promise<JWTPayload> {
  if (!token) throw new Error("missing token");
  const { payload } = await jwtVerify(token, jwks, {
    issuer: HOST_ORIGIN,
    audience: appOrigin,
  });
  return payload;
}

export function unauthorized(req: Request, message: string) {
  return json(req, { error: message }, 401);
}

/** Signs an Agent Card: JWS over RFC 8785 canonical JSON, key at a same-origin jku (spec §15.1). */
export async function cardSigner(origin: string) {
  const { privateKey, publicKey } = await generateKeyPair("ES256", {
    extractable: true,
  });
  const kid = "card-key-1";
  const publicJwk = {
    ...(await exportJWK(publicKey)),
    kid,
    alg: "ES256",
    use: "sig",
  };
  return {
    jwks: { keys: [publicJwk] },
    async sign(card: Record<string, unknown>) {
      const { signatures: _s, ...rest } = card;
      const jws = await new CompactSign(
        new TextEncoder().encode(canonicalJson(rest)),
      )
        .setProtectedHeader({
          alg: "ES256",
          kid,
          jku: `${origin}/.well-known/jwks.json`,
        })
        .sign(privateKey);
      const [protectedHeader, , signature] = jws.split(".");
      return {
        ...rest,
        signatures: [{ protected: protectedHeader, signature }],
      };
    },
  };
}

const bundles = new Map<string, Promise<string>>();

/** Bundles a browser entry file (and the SDK/blocks it imports) with esbuild. */
export function bundle(entry: string): Promise<string> {
  let p = bundles.get(entry);
  if (!p) {
    p = build({
      entryPoints: [path.join(ROOT, entry)],
      bundle: true,
      format: "esm",
      platform: "browser",
      target: "es2022",
      write: false,
      minify: true,
      logLevel: "silent",
    }).then((r) => r.outputFiles[0].text);
    bundles.set(entry, p);
  }
  return p;
}

export function html(body: string, headers: Record<string, string> = {}) {
  return new Response(body, {
    headers: { "Content-Type": "text/html; charset=utf-8", ...headers },
  });
}

export function lastUserText(
  messages: { role: string; content?: unknown }[],
): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === "user" && typeof messages[i].content === "string")
      return messages[i].content as string;
  }
  return "";
}

/** Reads AG-UI `bf-context:*` entries into a simple map. */
export function readContext(
  context: { description: string; value: string }[] | undefined,
) {
  const out: Record<
    string,
    { claims?: Record<string, string>; items?: { text: string }[] }
  > = {};
  for (const c of context ?? []) {
    if (!c.description.startsWith("bf-context:")) continue;
    try {
      out[c.description.slice("bf-context:".length)] = JSON.parse(c.value);
    } catch {
      /* ignore malformed context */
    }
  }
  return out;
}

export const BF_EXT = "https://blankframe.dev/ext/app/v0";
