// Translates between Phase 1 records and the shapes the rest of the host was
// written against (InstalledApp, Grant, MemoryItem…). HostStore keeps that
// older interface, so the host, relay and grants didn't have to change.

import type { MemoryItem, Preference, Profile } from "@/lib/bf/context";
import type { AppDescriptor } from "@/lib/bf/manifest";
import type {
  AuditEntry,
  Grant,
  InstalledApp,
  StoredMessage,
  Thread,
  UsageSession,
} from "@/lib/host/store";
import { bump, createRecord, isShareable, sourcesFor } from "./ops";
import {
  DEFAULT_GRANT,
  DEFAULT_RETENTION,
  SCHEMA,
  type Compartment,
  type InteractionEvent,
  type MessageRecord,
  type PreferenceBody,
  type ProfileBody,
  type Retention,
  type TextBody,
  type ThreadRecord,
  type VaultRecord,
} from "./records";

export const PROFILE_ID = "rec_profile";

const now = () => new Date().toISOString();

// ---- Vault ------------------------------------------------------------------

/** Expired or deleted items, and bodies this version can't read, aren't shown. */
function usable(r: VaultRecord, schema: string, at = Date.now()) {
  return (
    !r.deleted &&
    r.schema === schema &&
    (!r.policy.expiresAt || Date.parse(r.policy.expiresAt) > at)
  );
}

const sourceOf = (r: VaultRecord): MemoryItem["source"] =>
  r.provenance.claim === "inferred" ? "assistant-derived" : "user-stated";

const provenanceFor = (source: MemoryItem["source"], at: string) =>
  source === "assistant-derived"
    ? { claim: "inferred", by: "assistant", at }
    : { claim: "asserted", by: "user", at };

export function memoryFromRecord(r: VaultRecord): MemoryItem | undefined {
  if (r.kind !== "memory" || !usable(r, SCHEMA.memoryNote)) return undefined;
  return {
    id: r.id,
    topic: r.policy.labels[0] ?? "general",
    labels: r.policy.labels.length ? [...r.policy.labels] : ["general"],
    text: (r.body as TextBody).text,
    source: sourceOf(r),
    updatedAt: r.updatedAt,
    // The older shape has no "sensitive" or expiry: the record's whole rule
    // (ops.isShareable) decides, so delivery and the panel always agree.
    shareable: isShareable(r),
    confirmed: r.policy.confirmed,
  };
}

/**
 * The older shape's topic is the first label. A changed topic is the person's
 * edit, so it's theirs; the other labels keep who set them.
 */
function mergedLabels(r: VaultRecord, topic: string) {
  const labels = [
    topic,
    ...r.policy.labels.slice(1).filter((l) => l !== topic),
  ];
  const sources = sourcesFor(labels, r.policy.labelSources);
  if (r.policy.labels[0] !== topic) sources[topic] = "user";
  return {
    labels,
    labelSources: sources,
    suggestedLabels: (r.policy.suggestedLabels ?? []).filter(
      (l) => !labels.includes(l),
    ),
  };
}

/** Merges into the existing envelope, so sensitivity, sources and ext survive. */
export function recordFromMemory(
  m: MemoryItem,
  existing?: VaultRecord,
): VaultRecord {
  if (existing && !existing.deleted) {
    return bump(existing, (r) => ({
      ...r,
      body: { ...(r.body as object), text: m.text },
      policy: {
        ...r.policy,
        ...mergedLabels(r, m.topic),
        shareable: r.policy.sensitivity === "sensitive" ? false : m.shareable,
        confirmed: m.confirmed,
      },
    }));
  }
  return createRecord<TextBody>({
    id: m.id,
    kind: "memory",
    schema: SCHEMA.memoryNote,
    body: { text: m.text },
    provenance: provenanceFor(m.source, m.updatedAt),
    policy: {
      labels: [m.topic],
      labelSources: {
        [m.topic]: m.source === "assistant-derived" ? "agent" : "user",
      },
      shareable: m.shareable,
      confirmed: m.confirmed,
    },
    at: m.updatedAt,
  });
}

export function preferenceFromRecord(
  r: VaultRecord,
): (Preference & { id: string }) | undefined {
  if (r.kind !== "preference" || !usable(r, SCHEMA.preference))
    return undefined;
  const body = r.body as PreferenceBody;
  return {
    id: r.id,
    group: body.group,
    text: body.text,
    source: sourceOf(r),
    updatedAt: r.updatedAt,
    shareable: isShareable(r),
  };
}

export function recordFromPreference(
  p: Preference & { id: string },
  existing?: VaultRecord,
): VaultRecord {
  if (existing && !existing.deleted) {
    return bump(existing, (r) => ({
      ...r,
      body: { ...(r.body as object), group: p.group, text: p.text },
      policy: {
        ...r.policy,
        labels: [p.group],
        shareable: r.policy.sensitivity === "sensitive" ? false : p.shareable,
      },
    }));
  }
  return createRecord<PreferenceBody>({
    id: p.id,
    kind: "preference",
    schema: SCHEMA.preference,
    body: { group: p.group, text: p.text },
    provenance: provenanceFor(p.source, p.updatedAt),
    policy: { labels: [p.group], shareable: p.shareable, confirmed: true },
    at: p.updatedAt,
  });
}

/**
 * The profile as apps may receive it: empty unless the record itself may be
 * shared (shareable, confirmed, not sensitive, not deleted). A grant alone
 * isn't enough; both have to say yes.
 */
export function shareableProfileFromRecord(
  r: VaultRecord | undefined,
): Profile {
  return r && isShareable(r) ? profileFromRecord(r) : {};
}

/** Profile fields follow OpenID Connect claim names; `timeZone` is `zoneinfo`. */
export function profileFromRecord(r: VaultRecord | undefined): Profile {
  if (!r || r.deleted || r.schema !== SCHEMA.profile) return {};
  const { zoneinfo, ...rest } = r.body as ProfileBody;
  return zoneinfo ? { ...rest, timeZone: zoneinfo } : rest;
}

export function recordFromProfile(
  p: Profile,
  existing?: VaultRecord,
): VaultRecord {
  const { timeZone, ...rest } = p;
  const body: ProfileBody = timeZone ? { ...rest, zoneinfo: timeZone } : rest;
  if (existing && !existing.deleted) {
    return bump(existing, (r) => ({
      ...r,
      body: { ...(r.body as object), ...body },
    }));
  }
  return createRecord<ProfileBody>({
    id: PROFILE_ID,
    kind: "profile",
    schema: SCHEMA.profile,
    body,
    provenance: { claim: "asserted", by: "user", at: now() },
    // Shared only through the "profile" scope, which the person grants per app.
    policy: { shareable: true, confirmed: true },
  });
}

// ---- Interaction Log --------------------------------------------------------

export function retentionFor(
  transcriptsEnabled: boolean,
  current?: Retention,
): Retention {
  if (!transcriptsEnabled) return { kind: "off" };
  return current && current.kind !== "off" ? current : DEFAULT_RETENTION;
}

/** Installs saved before draft 0.6 call frame-hosted apps "browser-hosted". */
function currentNames(d: AppDescriptor): AppDescriptor {
  return (d.mode as string) === "browser-hosted"
    ? { ...d, mode: "frame-hosted" }
    : d;
}

export function appFromCompartment(c: Compartment): InstalledApp | undefined {
  if (!c.install || c.removedAt) return undefined;
  return {
    id: c.appId,
    descriptor: currentNames(c.install.descriptor),
    installedAt: c.installedAt,
    transcriptsEnabled: c.retention.kind !== "off",
    analysisEnabled: c.install.analysisEnabled,
    signature: c.install.signature,
    ...(c.install.modelOverride !== undefined && {
      modelOverride: c.install.modelOverride,
    }),
    installSubject: c.install.installSubject,
  };
}

/** Updates a compartment for a (re)written install. */
export function compartmentWithApp(
  c: Compartment,
  app: InstalledApp,
): Compartment {
  const wasStub = !c.install;
  return {
    ...c,
    rev: c.rev + 1,
    updatedAt: now(),
    name: app.descriptor.name || c.name,
    installedAt: wasStub ? app.installedAt : c.installedAt,
    retention: retentionFor(app.transcriptsEnabled, c.retention),
    install: {
      descriptor: app.descriptor,
      analysisEnabled: app.analysisEnabled,
      signature: app.signature,
      ...(app.modelOverride !== undefined && {
        modelOverride: app.modelOverride,
      }),
      installSubject: app.installSubject,
    },
  };
}

type Ev<K extends InteractionEvent["kind"]> = Extract<
  InteractionEvent,
  { kind: K }
>;

export const grantEventId = (compartment: string, scope: string) =>
  `grant:${compartment}:${scope}`;

export function grantFromEvent(e: Ev<"grant">, appId: string): Grant {
  return {
    appId,
    scope: e.scope,
    grantedAt: e.grantedAt,
    ...(e.expiresAt && { expiresAt: e.expiresAt }),
    duration: e.duration,
    grantedVia: e.grantedVia ?? DEFAULT_GRANT.grantedVia,
  };
}

export function eventFromGrant(g: Grant, compartment: string): Ev<"grant"> {
  return {
    id: grantEventId(compartment, g.scope),
    kind: "grant",
    compartment,
    scope: g.scope,
    grantedAt: g.grantedAt,
    duration: g.duration,
    grantedVia: g.grantedVia,
    ...(g.expiresAt && { expiresAt: g.expiresAt }),
  };
}

export function auditFromEvent(e: Ev<"audit">, appId: string): AuditEntry {
  return {
    id: e.id,
    at: e.at,
    appId,
    kind: e.action,
    ...(e.scope !== undefined && { scope: e.scope }),
    ...(e.detail !== undefined && { detail: e.detail }),
  };
}

export function usageFromEvent(e: Ev<"usage">, appId: string): UsageSession {
  return {
    id: e.id,
    appId,
    start: Date.parse(e.start),
    end: Date.parse(e.end),
  };
}

export function threadFromRecord(t: ThreadRecord, appId: string): Thread {
  return {
    id: t.id,
    appId,
    title: t.title,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
    ...(t.state !== undefined && { lastState: t.state }),
  };
}

export function recordFromThread(
  t: Thread,
  compartment: string,
  existing?: ThreadRecord,
): ThreadRecord {
  return {
    id: t.id,
    rev: (existing?.rev ?? 0) + 1,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
    compartment,
    title: t.title,
    ...(t.lastState !== undefined && { state: t.lastState }),
  };
}

export function messageFromRecord(
  m: MessageRecord,
  appId: string,
): StoredMessage {
  return {
    id: m.id,
    threadId: m.threadId,
    appId,
    role: m.role,
    text: m.text,
    at: m.at,
  };
}
