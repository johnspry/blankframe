import { isAllowedRequestContext } from "../request-context";

// Reads the response headers of an app's UI entry document at install time,
// so the host can check its Content-Security-Policy (spec §8.4). The
// browser can't read cross-origin headers itself. Stateless: nothing is
// stored. Only the host page may call it.
//
// Local addresses are allowed only when BF_ALLOW_LOCAL_APPS is not "false"
// (the mock phase). A public deployment must set it to "false" and also
// resolve and block private IP ranges, or this becomes an SSRF proxy.
const allowLocal = process.env.BF_ALLOW_LOCAL_APPS !== "false";

// The hosted demo only checks its own demo services, never an arbitrary address.
const hostedAppsHost = process.env.NEXT_PUBLIC_BF_APPS_HOST;
const DEMO_PORTS = ["4001", "4002", "4003", "4004", "4005", "4006"];
const isDemoService = (u: URL) =>
  u.protocol === "https:" &&
  u.hostname === hostedAppsHost &&
  DEMO_PORTS.includes(u.port);

export async function GET(req: Request) {
  if (!isAllowedRequestContext(req)) {
    return Response.json(
      { error: "Cross-origin requests are not allowed." },
      { status: 403 },
    );
  }
  const target = new URL(req.url).searchParams.get("url");
  let url: URL;
  try {
    url = new URL(target ?? "");
  } catch {
    return Response.json({ error: "Expected ?url=" }, { status: 400 });
  }
  if (hostedAppsHost && !isDemoService(url)) {
    return Response.json(
      { error: "This hosted demo only runs its own demo services." },
      { status: 400 },
    );
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    url.protocol !== "https:" &&
    !(allowLocal && local && url.protocol === "http:")
  ) {
    return Response.json(
      { error: "Only HTTPS app URLs can be checked." },
      { status: 400 },
    );
  }
  if (local && !allowLocal) {
    return Response.json(
      { error: "Local addresses are not allowed." },
      { status: 400 },
    );
  }
  try {
    const res = await fetch(url, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
    });
    return Response.json({
      status: res.status,
      csp: res.headers.get("content-security-policy"),
      xFrameOptions: res.headers.get("x-frame-options"),
    });
  } catch (e) {
    return Response.json(
      { error: `Could not reach the app: ${(e as Error).message}` },
      { status: 502 },
    );
  }
}
