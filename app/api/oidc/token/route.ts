import { publicOrigin } from "@/lib/server/public-origin";
import { issueToken, type IssueRequest } from "@/lib/server/oidc";
import { isAllowedRequestContext } from "../../request-context";

// Mock-phase token endpoint. Only the host page itself may call it: tokens
// are handed to apps by the host, never requested by apps directly.
export async function POST(req: Request) {
  if (!isAllowedRequestContext(req)) {
    return Response.json(
      { error: "Cross-origin requests are not allowed." },
      { status: 403 },
    );
  }
  const body = (await req.json().catch(() => undefined)) as
    | Partial<IssueRequest>
    | undefined;
  if (
    !body ||
    (body.kind !== "oidc" && body.kind !== "install") ||
    typeof body.appOrigin !== "string"
  ) {
    return Response.json(
      { error: "Expected { kind, appOrigin, scopes }." },
      { status: 400 },
    );
  }
  let appOrigin: string;
  try {
    appOrigin = new URL(body.appOrigin).origin;
  } catch {
    return Response.json({ error: "appOrigin is not a URL." }, { status: 400 });
  }
  if (body.kind === "oidc" && !body.accountId) {
    return Response.json(
      { error: "Sign in to BlankFrame first." },
      { status: 401 },
    );
  }
  const scopes = Array.isArray(body.scopes)
    ? body.scopes.filter((s): s is string => typeof s === "string")
    : [];
  const claims =
    body.claims && typeof body.claims === "object"
      ? Object.fromEntries(
          Object.entries(body.claims).filter(([, v]) => typeof v === "string"),
        )
      : undefined;
  const issuer = publicOrigin(req);
  const result = await issueToken(issuer, {
    kind: body.kind,
    appOrigin,
    scopes,
    accountId: body.accountId,
    installSubject: body.installSubject,
    claims: claims as Record<string, string> | undefined,
  });
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
