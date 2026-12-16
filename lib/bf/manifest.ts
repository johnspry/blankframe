// App description (spec §5): an A2A v1.0 Agent Card carrying the
// `blankframe` extension, or an MCP Server Card for browser-hosted apps.

import {
  sanitiseInputConfig,
  sanitisePageTheme,
  type InputBarConfig,
  type PageTheme,
} from "./input-config";

export const BF_EXTENSION_URI = "https://blankframe.dev/ext/app/v0";
export const AGENT_CARD_PATH = "/.well-known/agent-card.json";
export const LEGACY_AGENT_CARD_PATH = "/.well-known/agent.json";
export const MCP_SERVER_CARD_PATH = "/.well-known/mcp/server-card.json";

export type ModelMode = "app-hosted" | "browser-hosted";
export type UiLevel = 0 | 1 | 2;

export type AppTransport =
  | { kind: "agui"; url: string }
  | { kind: "a2a"; url: string }
  | { kind: "mcp"; url: string };

export interface AppExtensionParams {
  mode: ModelMode;
  transport?: { agui?: string; a2a?: boolean | string; mcp?: string };
  level: UiLevel;
  ui?: {
    entry?: string;
    allowedOrigins?: string[];
    themeAware?: boolean;
    /** Where the input bar sits and how it looks for this service. */
    input?: InputBarConfig;
    /** Colours for the chat page, at Level 0 and Level 1. */
    page?: PageTheme;
    /** App-hosted: sent to the service's own agent, unseen, when it first opens. */
    opening?: string;
    /** Browser-hosted: a read-only tool to call when it first opens. The person's model isn't involved. */
    openingTool?: string;
  };
  audio?: {
    input?: ("clip" | "stream")[];
    formats?: string[];
    stream?: string;
  };
  auth?: { oidc?: "none" | "preferred" | "required"; ownAccounts?: boolean };
  models?: { provider: string; model: string }[];
  scopes?: { install?: string[]; runtime?: string[] };
  dataDeletion?: string;
  icons?: { src: string; sizes?: string }[];
}

export interface AppSkill {
  id: string;
  name: string;
  description: string;
  tags: string[];
}

/** Everything the host needs about an app, normalised from its card. */
export interface AppDescriptor {
  /** The app's identity: the origin its card was served from. */
  id: string;
  origin: string;
  name: string;
  description: string;
  version: string;
  iconUrl?: string;
  cardUrl: string;
  mode: ModelMode;
  level: UiLevel;
  transport: AppTransport;
  ui: {
    entry?: string;
    allowedOrigins: string[];
    themeAware: boolean;
    input: InputBarConfig;
    page?: PageTheme;
    opening?: string;
    openingTool?: string;
  };
  audio?: AppExtensionParams["audio"];
  auth: { oidc: "none" | "preferred" | "required"; ownAccounts: boolean };
  models: { provider: string; model: string }[];
  scopes: { install: string[]; runtime: string[] };
  dataDeletion?: string;
  skills: AppSkill[];
  /** The raw card, kept for signature checks and display. */
  card: Record<string, unknown>;
}

export class ManifestError extends Error {}

function asString(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

function asStringArray(v: unknown): string[] {
  return Array.isArray(v)
    ? v.filter((x): x is string => typeof x === "string")
    : [];
}

function resolveUrl(value: string, base: string): string {
  return new URL(value, base).toString();
}

function sameOriginOrListed(
  url: string,
  origin: string,
  allowed: string[],
): boolean {
  if (url.startsWith("ui://")) return true;
  const o = new URL(url).origin;
  return o === origin || allowed.includes(o);
}

/**
 * Secure-context rule (spec §5.2): HTTPS only. `http://localhost` is allowed
 * so the mock phase can run without certificates.
 */
export function isAllowedAppUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol === "https:") return true;
    return (
      u.protocol === "http:" &&
      (u.hostname === "localhost" || u.hostname === "127.0.0.1")
    );
  } catch {
    return false;
  }
}

function parseSkills(v: unknown): AppSkill[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter(
      (s): s is Record<string, unknown> => typeof s === "object" && s !== null,
    )
    .map((s) => ({
      id: asString(s.id),
      name: asString(s.name),
      description: asString(s.description),
      tags: asStringArray(s.tags),
    }));
}

function findExtension(
  card: Record<string, unknown>,
): AppExtensionParams | undefined {
  const caps = card.capabilities as { extensions?: unknown } | undefined;
  const list = Array.isArray(caps?.extensions) ? caps.extensions : [];
  const ext = list.find(
    (e): e is { uri: string; params?: AppExtensionParams } =>
      typeof e === "object" &&
      e !== null &&
      (e as { uri?: unknown }).uri === BF_EXTENSION_URI,
  );
  return ext?.params;
}

function normaliseCommon(
  card: Record<string, unknown>,
  cardUrl: string,
  ext: AppExtensionParams | undefined,
  transport: AppTransport,
  defaults: { mode: ModelMode; level: UiLevel },
): AppDescriptor {
  const origin = new URL(cardUrl).origin;
  const allowedOrigins = asStringArray(ext?.ui?.allowedOrigins).map(
    (o) => new URL(o).origin,
  );
  const entry = ext?.ui?.entry ? resolveUrl(ext.ui.entry, cardUrl) : undefined;
  if (entry && !sameOriginOrListed(entry, origin, allowedOrigins)) {
    throw new ManifestError(
      "The UI entry point must be on the app's origin or in ui.allowedOrigins.",
    );
  }
  if (entry && !entry.startsWith("ui://") && !isAllowedAppUrl(entry)) {
    throw new ManifestError("The UI entry point must use HTTPS.");
  }
  const level = (ext?.level ?? defaults.level) as UiLevel;
  if (![0, 1, 2].includes(level))
    throw new ManifestError("level must be 0, 1 or 2.");
  if (level === 2 && !entry)
    throw new ManifestError("A Level 2 app needs ui.entry.");
  const mode = ext?.mode ?? defaults.mode;
  const icon = ext?.icons?.[0]?.src ?? (asString(card.iconUrl) || undefined);
  return {
    id: origin,
    origin,
    name: asString(card.name, origin),
    description: asString(card.description),
    version: asString(card.version, "0.0.0"),
    iconUrl: icon ? resolveUrl(icon, cardUrl) : undefined,
    cardUrl,
    mode,
    level,
    transport,
    ui: {
      entry,
      allowedOrigins,
      themeAware: Boolean(ext?.ui?.themeAware),
      input: sanitiseInputConfig(ext?.ui?.input),
      page: sanitisePageTheme(ext?.ui?.page),
      opening:
        mode === "app-hosted" && typeof ext?.ui?.opening === "string"
          ? ext.ui.opening.slice(0, 200)
          : undefined,
      openingTool:
        mode === "browser-hosted" &&
        typeof ext?.ui?.openingTool === "string" &&
        /^[\w.-]{1,128}$/.test(ext.ui.openingTool)
          ? ext.ui.openingTool
          : undefined,
    },
    audio: ext?.audio
      ? {
          ...ext.audio,
          stream: ext.audio.stream
            ? resolveUrl(ext.audio.stream, cardUrl)
            : undefined,
        }
      : undefined,
    auth: {
      oidc: ext?.auth?.oidc ?? "none",
      ownAccounts: Boolean(ext?.auth?.ownAccounts),
    },
    // Browser-hosted apps have no say in the model (spec §6.1), so their
    // declarations are dropped rather than shown.
    models:
      mode === "app-hosted" && Array.isArray(ext?.models) ? ext.models : [],
    scopes: {
      install: asStringArray(ext?.scopes?.install),
      runtime: asStringArray(ext?.scopes?.runtime),
    },
    dataDeletion: ext?.dataDeletion
      ? resolveUrl(ext.dataDeletion, cardUrl)
      : undefined,
    skills: parseSkills(card.skills),
    card,
  };
}

/** Parses an A2A v1.0 Agent Card (spec §5.2). */
export function parseAgentCard(card: unknown, cardUrl: string): AppDescriptor {
  if (typeof card !== "object" || card === null)
    throw new ManifestError("The Agent Card is not a JSON object.");
  const c = card as Record<string, unknown>;
  if (!asString(c.name)) throw new ManifestError("The Agent Card has no name.");
  const ext = findExtension(c);
  const interfaces = Array.isArray(c.supportedInterfaces)
    ? (c.supportedInterfaces as { url?: string; protocolBinding?: string }[])
    : [];
  const jsonRpc = interfaces.find(
    (i) => i.protocolBinding?.toUpperCase() === "JSONRPC",
  );
  // A v0.3 card has a top-level `url`.
  const a2aUrl =
    jsonRpc?.url ?? (typeof c.url === "string" ? c.url : undefined);

  let transport: AppTransport;
  if (ext?.transport?.agui) {
    transport = { kind: "agui", url: resolveUrl(ext.transport.agui, cardUrl) };
  } else if (ext?.transport?.mcp) {
    transport = { kind: "mcp", url: resolveUrl(ext.transport.mcp, cardUrl) };
  } else if (a2aUrl) {
    const url =
      typeof ext?.transport?.a2a === "string" ? ext.transport.a2a : a2aUrl;
    transport = { kind: "a2a", url: resolveUrl(url, cardUrl) };
  } else {
    throw new ManifestError(
      "The Agent Card names no endpoint the browser can talk to.",
    );
  }
  for (const u of [transport.url]) {
    if (!isAllowedAppUrl(u))
      throw new ManifestError("App endpoints must use HTTPS.");
  }
  const mode: ModelMode =
    transport.kind === "mcp" ? "browser-hosted" : "app-hosted";
  const desc = normaliseCommon(c, cardUrl, ext, transport, { mode, level: 0 });
  if (desc.mode !== mode) {
    throw new ManifestError(
      `mode "${desc.mode}" does not match a ${transport.kind} endpoint.`,
    );
  }
  return desc;
}

/**
 * Parses an MCP Server Card (spec §4.1). The card format is still in flux,
 * so only the fields every draft agrees on are read: name, description,
 * version and a remote endpoint.
 */
export function parseMcpServerCard(
  card: unknown,
  cardUrl: string,
): AppDescriptor {
  if (typeof card !== "object" || card === null)
    throw new ManifestError("The server card is not a JSON object.");
  const c = card as Record<string, unknown>;
  const remotes = Array.isArray(c.remotes)
    ? (c.remotes as { url?: string; type?: string }[])
    : [];
  const endpoint =
    remotes.find((r) => r.type === "streamable-http")?.url ??
    remotes[0]?.url ??
    asString(c.endpoint);
  if (!endpoint) throw new ManifestError("The server card names no endpoint.");
  const url = resolveUrl(endpoint, cardUrl);
  if (!isAllowedAppUrl(url))
    throw new ManifestError("App endpoints must use HTTPS.");
  const meta = (c._meta ?? {}) as Record<string, unknown>;
  const ext = (meta[BF_EXTENSION_URI] ?? undefined) as
    | AppExtensionParams
    | undefined;
  return normaliseCommon(
    { ...c, name: asString(c.title) || asString(c.name) },
    cardUrl,
    ext ? { ...ext, mode: "browser-hosted" } : undefined,
    { kind: "mcp", url },
    { mode: "browser-hosted", level: 1 },
  );
}

/** A bare MCP endpoint URL with no card (spec §5.1). */
export function describeBareMcpEndpoint(
  url: string,
  serverName?: string,
): AppDescriptor {
  if (!isAllowedAppUrl(url))
    throw new ManifestError("App endpoints must use HTTPS.");
  return normaliseCommon(
    { name: serverName ?? new URL(url).host },
    url,
    undefined,
    { kind: "mcp", url },
    { mode: "browser-hosted", level: 1 },
  );
}

/** Every origin the app may be reached on: its own, plus its declared ones. */
export function appOrigins(app: AppDescriptor): string[] {
  const set = new Set([
    app.origin,
    ...app.ui.allowedOrigins,
    new URL(app.transport.url).origin,
  ]);
  if (app.audio?.stream) {
    const u = new URL(app.audio.stream);
    set.add(`${u.protocol === "wss:" ? "https:" : "http:"}//${u.host}`);
  }
  return [...set];
}
