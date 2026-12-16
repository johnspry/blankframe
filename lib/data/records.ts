// Phase 1 record shapes (docs/data-architecture.md, Phase 1). Two domains:
// the Profile Vault (who you are) and the Interaction Log (what happened).
// Vault records fix an envelope and leave the body open, so the memory
// structure can be decided later without a migration.
//
// Defaults: each field says `@default` when it has one, or "Required" when the
// writer must supply it. The values live in the DEFAULTS constants below, and
// the code that creates records reads them from there.

import type { AppDescriptor } from "@/lib/bf/manifest";
import type { SignatureStatus } from "@/lib/bf/card-signature";

/** Fields every record has, in both domains. */
export interface RecordBase {
  /** Required. Never reused, even after deletion. */
  id: string;
  /** Goes up by one on every change. @default 1 (FIRST_REV) */
  rev: number;
  /** ISO 8601. @default the time of creation */
  createdAt: string;
  /** ISO 8601. @default createdAt, then the time of each change */
  updatedAt: string;
  /**
   * Tombstone: the content is wiped and the id stays, so the item can't come back.
   * @default absent (not deleted)
   */
  deleted?: { at: string; reason: "user" | "retention" | "import" | "error" };
}

// ---- Profile Vault ----------------------------------------------------------

/** Who set a label: the person, BlankFrame's agent, or an imported file. */
export type LabelSource = "user" | "agent" | "import";

export interface VaultPolicy {
  /** Apps with a matching grant may receive it. @default false (private) */
  shareable: boolean;
  /**
   * Items the agent suggested stay private until the person confirms them (spec §12.6).
   * @default false when `provenance.claim` is "inferred", otherwise true
   */
  confirmed: boolean;
  /** Sensitive items are never shared with apps. @default "normal" */
  sensitivity: "normal" | "sensitive";
  /** What grants match on: `context.memory.read:<label>`. @default [] */
  labels: string[];
  /**
   * Who set each label in `labels`. A label with no entry counts as "user".
   * "user" labels are pinned: the agent never removes them. The agent may
   * remove its own ("agent") and imported ones, which only makes things more
   * private (docs/sharing-model.md).
   * @default absent (every label counts as "user")
   */
  labelSources?: Record<string, LabelSource>;
  /**
   * Labels the agent proposed for an item that is already shareable. They
   * don't count for sharing until the person accepts them, since adding a
   * label would let more apps see the item.
   * @default absent (none)
   */
  suggestedLabels?: string[];
  /** ISO 8601. After this the item is no longer used. @default absent (never expires) */
  expiresAt?: string;
}

export interface SourceRef {
  /** Required. May point at a compartment that has since been removed. */
  compartment: string;
  /** @default absent (the whole compartment) */
  threadId?: string;
  /** @default absent (the whole thread) */
  messageId?: string;
}

export interface VaultProvenance {
  /** Required. "asserted" when the person said it, "inferred" when the agent suggested it. */
  claim: "asserted" | "observed" | "inferred" | "imported" | (string & {});
  /** Required. "user", "assistant:<model>" or "import:<file>". */
  by: string;
  /** Required. ISO 8601. */
  at: string;
  /** Where it came from in the Interaction Log. @default absent */
  sources?: SourceRef[];
}

export interface VaultRecord<B = unknown> extends RecordBase {
  /** Required. Open set: "profile", "preference" and "memory" today. */
  kind: string;
  /** Required. Versioned body schema, owned by whatever wrote the body (see SCHEMA). */
  schema: string;
  /** @default "application/json" (DEFAULT_MEDIA_TYPE) */
  mediaType: string;
  /** Required. `null` only on a tombstone. */
  body: B;
  /** @default DEFAULT_POLICY, with `confirmed` set from the claim */
  policy: VaultPolicy;
  /** Required. */
  provenance: VaultProvenance;
  /** Links to other records, e.g. `{ rel: "supersedes", to: id }`. @default absent */
  links?: { rel: string; to: string }[];
  /** ISO 8601. When the fact became true. @default absent (always) */
  validFrom?: string;
  /** ISO 8601. When the fact stopped being true. @default absent (still true) */
  validUntil?: string;
  /** Unknown fields, kept unchanged on every round trip. @default absent */
  ext?: Record<string, unknown>;
}

/**
 * Body schemas used today; later memory systems add their own.
 * Profile fields use OpenID Connect claim names. All are optional: absent means not given.
 */
export interface ProfileBody {
  name?: string;
  pronouns?: string;
  locale?: string;
  zoneinfo?: string;
  picture?: string;
  email?: string;
}
export interface TextBody {
  /** Required. Plain text. */
  text: string;
}
export interface PreferenceBody extends TextBody {
  /** Required. Also the record's only label, e.g. "units". */
  group: string;
}

export const SCHEMA = {
  profile: "bf.profile.oidc/0",
  preference: "bf.preference.text/0",
  memoryNote: "bf.memory.note/0",
} as const;

export const FIRST_REV = 1;
export const DEFAULT_MEDIA_TYPE = "application/json";

/** A new vault record starts private, normal and unlabelled. */
export const DEFAULT_POLICY: Readonly<Omit<VaultPolicy, "expiresAt">> = {
  shareable: false,
  confirmed: true,
  sensitivity: "normal",
  labels: [],
};

/** Suggestions the agent inferred start unconfirmed; everything else confirmed. */
export const defaultConfirmed = (claim: VaultProvenance["claim"]) =>
  claim !== "inferred";

// ---- Interaction Log --------------------------------------------------------

/** How long conversations are kept. @default { kind: "forever" } (DEFAULT_RETENTION) */
export type Retention =
  | { kind: "forever" }
  | { kind: "days"; days: number }
  | { kind: "off" };

/** What BlankFrame needs to run an installed app (decision 1.1). */
export interface InstallInfo {
  /** Required. The app's card, as reviewed at install. */
  descriptor: AppDescriptor;
  /** Required. Chosen in the install review. */
  analysisEnabled: boolean;
  /** Required. Checked at install. */
  signature: SignatureStatus;
  /** Browser-hosted apps only: the user's per-app model choice. @default absent (the user's model) */
  modelOverride?: string;
  /** Anonymous per-install subject, for apps that need no account. @default a random UUID */
  installSubject: string;
}

export const ASSISTANT = {
  appId: "assistant",
  compartment: "cmp_assistant",
  thread: "thr_assistant",
} as const;

/** One per install (decision 1.2), plus one for the BlankFrame assistant. */
export interface Compartment extends RecordBase {
  /** Required. The app's origin, or "assistant". The compartment's own `id` is random. */
  appId: string;
  /** @default the app's card name; before install, its hostname; "Your agent" for the assistant */
  name: string;
  /** ISO 8601. @default the time the compartment was created */
  installedAt: string;
  /** @default DEFAULT_RETENTION, or { kind: "off" } if the install review said not to save */
  retention: Retention;
  /** Present while the app is installed. @default absent */
  install?: InstallInfo;
  /** Set when the app was removed and the person kept its history. @default absent */
  removedAt?: string;
}

export interface ThreadRecord extends RecordBase {
  /** Required. */
  compartment: string;
  /** @default the first 60 characters of the first user message, else "Conversation" */
  title: string;
  /** The app's own state for this conversation, handed back on the next run. @default absent */
  state?: unknown;
}

export interface MessageRecord extends RecordBase {
  /** Required. */
  compartment: string;
  /** Required. */
  threadId: string;
  /** Required. */
  role: "user" | "assistant";
  /** Required. */
  text: string;
  /** Required. ISO 8601. */
  at: string;
}

export type AuditAction =
  | "install"
  | "remove"
  | "grant"
  | "revoke"
  | "deny"
  | "context-delivery"
  | "audio-start"
  | "audio-stop"
  | "handoff"
  | "analysis";

export type InteractionEvent =
  | {
      id: string;
      kind: "usage";
      compartment: string;
      start: string;
      end: string;
    }
  | {
      id: string;
      kind: "audit";
      compartment: string;
      at: string;
      action: AuditAction;
      /** @default absent */
      scope?: string;
      /** @default absent */
      detail?: string;
    }
  | {
      id: string;
      kind: "grant";
      compartment: string;
      scope: string;
      grantedAt: string;
      /** @default "until-revoked" (DEFAULT_GRANT) */
      duration: "once" | "session" | "until-revoked";
      /** @default "install" (DEFAULT_GRANT) */
      grantedVia?: "install" | "runtime" | "assistant";
      /** ISO 8601. @default absent (no expiry) */
      expiresAt?: string;
    };

export const DEFAULT_RETENTION: Retention = { kind: "forever" };

export const DEFAULT_GRANT = {
  duration: "until-revoked",
  grantedVia: "install",
} as const;

export interface Vault {
  records: VaultRecord[];
}

export interface InteractionLog {
  compartments: Compartment[];
  threads: ThreadRecord[];
  messages: MessageRecord[];
  events: InteractionEvent[];
}

export interface UserDataSnapshot {
  vault: Vault;
  log: InteractionLog;
}
