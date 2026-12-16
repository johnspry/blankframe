// Install by URL (spec §5.1, §15.1). No registry: the user goes to an app's
// URL, the host reads its card and shows the install screen.

import {
  verifyCardSignature,
  type SignatureStatus,
} from "@/lib/bf/card-signature";
import { checkAppCsp, type CspCheck } from "@/lib/bf/csp";
import { lookalikeWarnings, type LookalikeWarning } from "@/lib/bf/lookalike";
import {
  AGENT_CARD_PATH,
  LEGACY_AGENT_CARD_PATH,
  MCP_SERVER_CARD_PATH,
  ManifestError,
  describeBareMcpEndpoint,
  isAllowedAppUrl,
  parseAgentCard,
  parseMcpServerCard,
  type AppDescriptor,
} from "@/lib/bf/manifest";
import { isKnownScope } from "@/lib/bf/scopes";
import { DEMO_APPS, HOSTED_DEMO } from "@/lib/host/demo-apps";

export interface InstallPreview {
  descriptor: AppDescriptor;
  signature: SignatureStatus;
  /** Only for Level 2 apps with an https entry: the entry document's CSP check. */
  csp?: CspCheck;
  warnings: LookalikeWarning[];
  unknownScopes: string[];
  /** Blocking problems: the install button is disabled. */
  blockers: string[];
}

export function normaliseInput(input: string): URL {
  const trimmed = input.trim();
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)
    ? trimmed
    : /^(localhost|127\.0\.0\.1)(:|\/|$)/.test(trimmed)
      ? `http://${trimmed}`
      : `https://${trimmed}`;
  const url = new URL(withScheme);
  if (!isAllowedAppUrl(url.toString()))
    throw new ManifestError("Apps must be served over HTTPS.");
  return url;
}

async function tryJson(
  url: string,
  fetchImpl: typeof fetch,
): Promise<unknown | undefined> {
  try {
    const res = await fetchImpl(url, {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return undefined;
    return await res.json();
  } catch {
    return undefined;
  }
}

export async function discover(
  input: string,
  fetchImpl: typeof fetch = fetch,
): Promise<AppDescriptor> {
  const url = normaliseInput(input);
  // The hosted demo runs only its own pretend services; other apps need a local copy.
  if (
    HOSTED_DEMO &&
    !DEMO_APPS.some((a) => new URL(`https://${a.url}`).origin === url.origin)
  )
    throw new ManifestError(
      "This online demo only runs its own demo services. To try your own app, run BlankFrame on your computer.",
    );
  const origin = url.origin;
  const agentCard =
    (await tryJson(origin + AGENT_CARD_PATH, fetchImpl)) ??
    (await tryJson(origin + LEGACY_AGENT_CARD_PATH, fetchImpl));
  if (agentCard) return parseAgentCard(agentCard, origin + AGENT_CARD_PATH);
  const serverCard = await tryJson(origin + MCP_SERVER_CARD_PATH, fetchImpl);
  if (serverCard)
    return parseMcpServerCard(serverCard, origin + MCP_SERVER_CARD_PATH);
  if (url.pathname !== "/" && url.pathname !== "")
    return describeBareMcpEndpoint(url.toString());
  throw new ManifestError(
    "No Agent Card or MCP Server Card was found at that address.",
  );
}

export interface PreviewDeps {
  fetchImpl?: typeof fetch;
  hostOrigin: string;
  installedOrigins: string[];
  /** Reads an app document's headers through the host (`/api/inspect`). */
  inspect?: (
    url: string,
  ) => Promise<{ csp: string | null } | { error: string }>;
}

export async function preview(
  input: string,
  deps: PreviewDeps,
): Promise<InstallPreview> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const descriptor = await discover(input, fetchImpl);
  const blockers: string[] = [];
  const signature = await verifyCardSignature(
    descriptor.card,
    descriptor.cardUrl,
    async (u) => (await fetchImpl(u)).json(),
  );
  if (signature.status === "invalid")
    blockers.push(
      `The app's signature doesn't check out: ${signature.reason}.`,
    );

  let csp: CspCheck | undefined;
  const entry = descriptor.ui.entry;
  if (descriptor.level === 2 && entry && !entry.startsWith("ui://")) {
    const inspected = deps.inspect
      ? await deps.inspect(entry)
      : { error: "no inspector" };
    if ("error" in inspected) {
      csp = { ok: false, problems: [inspected.error] };
    } else {
      const allowed = [
        ...descriptor.ui.allowedOrigins,
        new URL(descriptor.transport.url).origin,
      ];
      if (descriptor.audio?.stream) {
        const a = new URL(descriptor.audio.stream);
        allowed.push(
          `${a.protocol === "wss:" ? "https:" : "http:"}//${a.host}`,
        );
      }
      csp = checkAppCsp(
        inspected.csp,
        new URL(entry).origin,
        allowed,
        deps.hostOrigin,
      );
    }
    if (!csp.ok)
      blockers.push(
        "The app's security policy is missing or broader than it declares.",
      );
  }

  const warnings = lookalikeWarnings(
    descriptor.origin,
    deps.installedOrigins.filter((o) => o !== descriptor.origin),
  );
  const unknownScopes = [
    ...descriptor.scopes.install,
    ...descriptor.scopes.runtime,
  ].filter((s) => !isKnownScope(s));
  return { descriptor, signature, csp, warnings, unknownScopes, blockers };
}
