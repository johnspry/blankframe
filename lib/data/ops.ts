// Operations on Phase 1 data, as pure functions. The record edits are used by
// the IndexedDB stores; the snapshot functions apply the same rules to a
// whole snapshot (tests and fixtures).

import { grantCovers } from "@/lib/bf/scopes";
import { sortableId } from "./ids";
import {
  DEFAULT_MEDIA_TYPE,
  DEFAULT_POLICY,
  FIRST_REV,
  SCHEMA,
  defaultConfirmed,
} from "./records";
import type {
  Compartment,
  InteractionEvent,
  LabelSource,
  Retention,
  SourceRef,
  UserDataSnapshot,
  VaultPolicy,
  VaultProvenance,
  VaultRecord,
} from "./records";

type Snap = UserDataSnapshot;

const now = () => new Date().toISOString();

// ---- One record -------------------------------------------------------------
// Each edit returns the changed record; `bump` adds the revision. The stores
// and the snapshot functions below both use these, so the rules live once.

export type RecordEdit = (r: VaultRecord) => VaultRecord;

/** Applies an edit with a new revision. Tombstones can't be edited. */
export function bump(r: VaultRecord, edit: RecordEdit): VaultRecord {
  if (r.deleted) return r;
  return { ...edit(r), rev: r.rev + 1, updatedAt: now() };
}

export const confirm: RecordEdit = (r) => ({
  ...r,
  policy: { ...r.policy, confirmed: true },
});

export const withShareable =
  (shareable: boolean): RecordEdit =>
  (r) => ({ ...r, policy: { ...r.policy, shareable } });

/** Marking an item sensitive also stops it being shareable. */
export const withSensitive =
  (sensitive: boolean): RecordEdit =>
  (r) => ({
    ...r,
    policy: {
      ...r.policy,
      sensitivity: sensitive ? "sensitive" : "normal",
      shareable: sensitive ? false : r.policy.shareable,
    },
  });

export const withText =
  (text: string): RecordEdit =>
  (r) => ({ ...r, body: { ...(r.body as object), text } });

export const withProfileField =
  (field: string, value: string): RecordEdit =>
  (r) => {
    const body = { ...(r.body as Record<string, string>) };
    if (value.trim()) body[field] = value.trim();
    else delete body[field];
    return { ...r, body };
  };

// ---- Labels -----------------------------------------------------------------
// Privacy only ratchets one way on its own (docs/sharing-model.md): the agent
// may make an item more private without asking, never less.

/** Who set a label. A label with no recorded source counts as the person's. */
export const labelSourceOf = (r: VaultRecord, label: string): LabelSource =>
  r.policy.labelSources?.[label] ?? "user";

const without = (list: string[] | undefined, item: string) =>
  (list ?? []).filter((l) => l !== item);

/** Keeps only the sources of labels the record still has. */
export function sourcesFor(
  labels: string[],
  sources: VaultPolicy["labelSources"],
): Record<string, LabelSource> {
  return Object.fromEntries(
    labels.flatMap((l) => (sources?.[l] ? [[l, sources[l]]] : [])),
  );
}

/**
 * Adds a label. On an item that is already shareable, a label from the agent
 * becomes a suggestion instead: a new label would let more apps see it.
 */
export const addLabel =
  (label: string, by: LabelSource): RecordEdit =>
  (r) => {
    const p = r.policy;
    if (p.labels.includes(label)) return r;
    if (by === "agent" && p.shareable) {
      if (p.suggestedLabels?.includes(label)) return r;
      return {
        ...r,
        policy: {
          ...p,
          suggestedLabels: [...(p.suggestedLabels ?? []), label],
        },
      };
    }
    return {
      ...r,
      policy: {
        ...p,
        labels: [...p.labels, label],
        labelSources: { ...p.labelSources, [label]: by },
        suggestedLabels: without(p.suggestedLabels, label),
      },
    };
  };

/** Removes a label. The agent can't remove one the person set (it's pinned). */
export const removeLabel =
  (label: string, by: LabelSource): RecordEdit =>
  (r) => {
    if (!r.policy.labels.includes(label)) return r;
    if (by === "agent" && labelSourceOf(r, label) === "user") return r;
    const labels = without(r.policy.labels, label);
    return {
      ...r,
      policy: {
        ...r.policy,
        labels,
        labelSources: sourcesFor(labels, r.policy.labelSources),
      },
    };
  };

/** The person accepts a suggested label: it now counts, and is theirs (pinned). */
export const acceptSuggestedLabel =
  (label: string): RecordEdit =>
  (r) =>
    r.policy.suggestedLabels?.includes(label) ? addLabel(label, "user")(r) : r;

export const dismissSuggestedLabel =
  (label: string): RecordEdit =>
  (r) => ({
    ...r,
    policy: {
      ...r.policy,
      suggestedLabels: without(r.policy.suggestedLabels, label),
    },
  });

/**
 * Deleting a vault item leaves a tombstone: the id, kind and revision stay so
 * the deletion can't be undone by a backup or an import; the content goes.
 */
export function tombstone(
  r: VaultRecord,
  reason: NonNullable<VaultRecord["deleted"]>["reason"] = "user",
): VaultRecord {
  if (r.deleted) return r;
  const at = now();
  return {
    id: r.id,
    kind: r.kind,
    schema: r.schema,
    mediaType: r.mediaType,
    createdAt: r.createdAt,
    rev: r.rev + 1,
    updatedAt: at,
    body: null,
    policy: {
      shareable: false,
      confirmed: false,
      sensitivity: "normal",
      labels: [],
    },
    provenance: {
      claim: r.provenance.claim,
      by: r.provenance.by,
      at: r.provenance.at,
    },
    deleted: { at, reason },
  };
}

/** A new vault record with safe defaults: private, normal sensitivity. */
export function createRecord<B>(init: {
  id: string;
  kind: string;
  schema: string;
  body: B;
  provenance: VaultProvenance;
  policy?: Partial<VaultPolicy>;
  at?: string;
}): VaultRecord<B> {
  const at = init.at ?? now();
  return {
    id: init.id,
    rev: FIRST_REV,
    createdAt: at,
    updatedAt: at,
    kind: init.kind,
    schema: init.schema,
    mediaType: DEFAULT_MEDIA_TYPE,
    body: init.body,
    policy: {
      ...DEFAULT_POLICY,
      labels: [...DEFAULT_POLICY.labels],
      confirmed: defaultConfirmed(init.provenance.claim),
      ...init.policy,
    },
    provenance: init.provenance,
  };
}

// ---- Snapshot ---------------------------------------------------------------

function editRecord(snap: Snap, id: string, edit: RecordEdit): Snap {
  return {
    ...snap,
    vault: {
      records: snap.vault.records.map((r) => (r.id === id ? bump(r, edit) : r)),
    },
  };
}

/**
 * Can this item leave the browser at all? Shareable, confirmed, not
 * sensitive, not expired and not deleted. This is the record's key of the two;
 * the app's grant is the other.
 */
export function isShareable(r: VaultRecord, at = Date.now()): boolean {
  return (
    !r.deleted &&
    r.policy.shareable &&
    r.policy.confirmed &&
    r.policy.sensitivity !== "sensitive" &&
    (!r.policy.expiresAt || Date.parse(r.policy.expiresAt) > at)
  );
}

/** Bodies this version knows how to send. Others are kept but never sent. */
const SENDABLE = new Set<string>(Object.values(SCHEMA));

export function confirmRecord(snap: Snap, id: string): Snap {
  return editRecord(snap, id, confirm);
}

export function setShareable(snap: Snap, id: string, shareable: boolean): Snap {
  return editRecord(snap, id, withShareable(shareable));
}

export function setSensitive(snap: Snap, id: string, sensitive: boolean): Snap {
  return editRecord(snap, id, withSensitive(sensitive));
}

export function setText(snap: Snap, id: string, text: string): Snap {
  return editRecord(snap, id, withText(text));
}

export function setProfileField(
  snap: Snap,
  id: string,
  field: string,
  value: string,
): Snap {
  return editRecord(snap, id, withProfileField(field, value));
}

export function deleteRecord(snap: Snap, id: string): Snap {
  return {
    ...snap,
    vault: {
      records: snap.vault.records.map((r) => (r.id === id ? tombstone(r) : r)),
    },
  };
}

// ---- Interaction Log --------------------------------------------------------

export function setRetention(
  snap: Snap,
  compartment: string,
  retention: Retention,
): Snap {
  return {
    ...snap,
    log: {
      ...snap.log,
      compartments: snap.log.compartments.map((c) =>
        c.id === compartment
          ? { ...c, retention, rev: c.rev + 1, updatedAt: now() }
          : c,
      ),
    },
  };
}

export function deleteThread(snap: Snap, threadId: string): Snap {
  return {
    ...snap,
    log: {
      ...snap.log,
      threads: snap.log.threads.filter((t) => t.id !== threadId),
      messages: snap.log.messages.filter((m) => m.threadId !== threadId),
    },
  };
}

/**
 * Removing an app's history removes its whole compartment: conversations,
 * usage, grants and audit (decisions 1.2 and 1.3). Memories that came from it
 * stay, and their source then reads "deleted".
 */
export function removeCompartment(snap: Snap, compartment: string): Snap {
  return {
    ...snap,
    log: {
      compartments: snap.log.compartments.filter((c) => c.id !== compartment),
      threads: snap.log.threads.filter((t) => t.compartment !== compartment),
      messages: snap.log.messages.filter((m) => m.compartment !== compartment),
      events: snap.log.events.filter((e) => e.compartment !== compartment),
    },
  };
}

export function revokeGrant(snap: Snap, eventId: string): Snap {
  const grant = snap.log.events.find(
    (e) => e.id === eventId && e.kind === "grant",
  );
  if (!grant || grant.kind !== "grant") return snap;
  const audit: InteractionEvent = {
    id: sortableId("ev"),
    kind: "audit",
    compartment: grant.compartment,
    at: now(),
    action: "revoke",
    scope: grant.scope,
  };
  return {
    ...snap,
    log: {
      ...snap.log,
      events: [...snap.log.events.filter((e) => e.id !== eventId), audit],
    },
  };
}

// ---- Reading ----------------------------------------------------------------

export type SourceStatus =
  | { status: "ok"; compartment: Compartment; threadTitle?: string }
  | { status: "deleted" };

/** Where a memory came from. Its source may since have been deleted. */
export function resolveSource(snap: Snap, ref: SourceRef): SourceStatus {
  const compartment = snap.log.compartments.find(
    (c) => c.id === ref.compartment,
  );
  if (!compartment) return { status: "deleted" };
  if (!ref.threadId) return { status: "ok", compartment };
  const thread = snap.log.threads.find((t) => t.id === ref.threadId);
  return thread
    ? { status: "ok", compartment, threadTitle: thread.title }
    : { status: "deleted" };
}

export function grantsOf(snap: Snap, compartment?: string) {
  return snap.log.events.filter(
    (e): e is Extract<InteractionEvent, { kind: "grant" }> =>
      e.kind === "grant" && (!compartment || e.compartment === compartment),
  );
}

/** The scopes that would carry this record to an app. */
function scopesFor(r: VaultRecord): string[] {
  if (r.kind === "profile") return ["profile", "email"];
  if (r.kind === "preference")
    return r.policy.labels.map((l) => `context.preferences.read:${l}`);
  return r.policy.labels.map((l) => `context.memory.read:${l}`);
}

/** Which installed apps currently receive this record. */
export function appsThatCanSee(snap: Snap, r: VaultRecord): Compartment[] {
  if (!isShareable(r) || !SENDABLE.has(r.schema)) return [];
  const wanted = scopesFor(r);
  const ids = new Set(
    grantsOf(snap)
      // An expired grant is never used for delivery (GrantManager.list).
      .filter((g) => !g.expiresAt || Date.parse(g.expiresAt) > Date.now())
      .filter((g) => wanted.some((w) => grantCovers(g.scope, w)))
      .map((g) => g.compartment),
  );
  // Only installed apps receive anything; a removed app's history holds no say.
  return snap.log.compartments.filter(
    (c) => ids.has(c.id) && c.install && !c.removedAt,
  );
}

export function usageMinutes(snap: Snap, compartment: string): number {
  return Math.round(
    snap.log.events
      .filter((e) => e.kind === "usage" && e.compartment === compartment)
      .reduce(
        (sum, e) =>
          e.kind === "usage"
            ? sum + (Date.parse(e.end) - Date.parse(e.start))
            : sum,
        0,
      ) / 60_000,
  );
}
