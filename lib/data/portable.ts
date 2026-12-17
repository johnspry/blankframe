// Export and import (docs/data-architecture.md, Phase 2). Pure functions over
// a snapshot, so the rules can be tested without a browser:
//
//   bf-profile/1   JSON: the person's vault records, for another BlankFrame
//   Markdown       the profile as text, for pasting into another assistant
//   bf-history/1   NDJSON: one app's conversations, for the person's archive
//
// Either file can be wrapped in a passphrase (compact JWE). Profile and
// history are never bundled together (decision 2.3).

import { CompactEncrypt, compactDecrypt } from "jose";
import { sourcesFor } from "./ops";
import {
  SCHEMA,
  type Compartment,
  type LabelSource,
  type MessageRecord,
  type ProfileBody,
  type TextBody,
  type ThreadRecord,
  type UserDataSnapshot,
  type VaultPolicy,
  type VaultRecord,
} from "./records";

export const PROFILE_FORMAT = "bf-profile/1";
export const HISTORY_FORMAT = "bf-history/1";

// ---- Profile: bf-profile/1 ---------------------------------------------------

export interface ProfileFile {
  format: typeof PROFILE_FORMAT;
  exportedAt: string;
  records: VaultRecord[];
}

export interface ProfileExportOptions {
  /** Items marked sensitive are left out unless this is set (decision 2.1). */
  includeSensitive?: boolean;
  at?: string;
}

const live = (r: VaultRecord) => !r.deleted;
const allowed = (r: VaultRecord, includeSensitive?: boolean) =>
  includeSensitive || r.policy.sensitivity !== "sensitive";

/**
 * The vault as a file. Tombstones stay behind (they only mean something on
 * this device), and so do `provenance.sources`, which point into this
 * device's history. Derived data isn't in the vault, so it's never exported.
 */
export function exportProfile(
  snap: UserDataSnapshot,
  opts: ProfileExportOptions = {},
): ProfileFile {
  return {
    format: PROFILE_FORMAT,
    exportedAt: opts.at ?? new Date().toISOString(),
    records: snap.vault.records
      .filter((r) => live(r) && allowed(r, opts.includeSensitive))
      .map((r) => {
        const { sources: _here, ...provenance } = r.provenance;
        return structuredClone({ ...r, provenance });
      }),
  };
}

/** How many items an export would leave out for being sensitive. */
export function sensitiveCount(snap: UserDataSnapshot): number {
  return snap.vault.records.filter(
    (r) => live(r) && r.policy.sensitivity === "sensitive",
  ).length;
}

// ---- Profile: Markdown -------------------------------------------------------

const PROFILE_LABELS: [keyof ProfileBody, string][] = [
  ["name", "Name"],
  ["pronouns", "Pronouns"],
  ["locale", "Language"],
  ["zoneinfo", "Time zone"],
  ["email", "Email"],
];

const textOf = (r: VaultRecord) =>
  typeof (r.body as TextBody | null)?.text === "string"
    ? (r.body as TextBody).text.trim()
    : "";

/**
 * The profile as Markdown, for pasting into another AI assistant. Only what
 * the person has confirmed: the agent's open suggestions aren't facts yet.
 * Bodies this version doesn't know are left out rather than guessed at.
 */
export function profileMarkdown(
  snap: UserDataSnapshot,
  opts: Pick<ProfileExportOptions, "includeSensitive"> = {},
): string {
  const records = snap.vault.records.filter(
    (r) => live(r) && r.policy.confirmed && allowed(r, opts.includeSensitive),
  );
  const out = ["# About me", ""];

  const profile = records.find(
    (r) => r.kind === "profile" && r.schema === SCHEMA.profile,
  );
  const body = (profile?.body ?? {}) as ProfileBody;
  const fields = PROFILE_LABELS.filter(([k]) => body[k]?.trim());
  for (const [k, label] of fields) out.push(`- **${label}:** ${body[k]}`);
  if (fields.length) out.push("");

  const section = (title: string, items: VaultRecord[]) => {
    const lines = items.map(textOf).filter(Boolean);
    if (!lines.length) return;
    out.push(`## ${title}`, "", ...lines.map((l) => `- ${l}`), "");
  };
  section(
    "Preferences",
    records.filter(
      (r) => r.kind === "preference" && r.schema === SCHEMA.preference,
    ),
  );

  const memories = records.filter(
    (r) => r.kind === "memory" && r.schema === SCHEMA.memoryNote,
  );
  const byLabel = new Map<string, VaultRecord[]>();
  for (const m of memories) {
    const label = m.policy.labels[0] ?? "general";
    byLabel.set(label, [...(byLabel.get(label) ?? []), m]);
  }
  if (byLabel.size) out.push("## What I've told my assistant", "");
  for (const [label, items] of [...byLabel].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const lines = items.map(textOf).filter(Boolean);
    if (!lines.length) continue;
    out.push(
      `### ${label[0].toUpperCase()}${label.slice(1)}`,
      "",
      ...lines.map((l) => `- ${l}`),
      "",
    );
  }
  return out.join("\n").trimEnd() + "\n";
}

// ---- Profile: import ---------------------------------------------------------

export class ImportError extends Error {}

/** Reads a bf-profile/1 file. Throws ImportError if it isn't one. */
export function parseProfileFile(text: string): ProfileFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ImportError("This file isn't a BlankFrame profile.");
  }
  const d = data as {
    format?: unknown;
    exportedAt?: unknown;
    records?: unknown;
  } | null;
  if (!d || typeof d !== "object" || typeof d.format !== "string")
    throw new ImportError("This file isn't a BlankFrame profile.");
  if (d.format.startsWith("bf-history/"))
    throw new ImportError(
      "This is a history file. Only profiles can be brought in.",
    );
  if (d.format !== PROFILE_FORMAT)
    throw new ImportError(
      d.format.startsWith("bf-profile/")
        ? "This profile was made by a newer BlankFrame."
        : "This file isn't a BlankFrame profile.",
    );
  if (!Array.isArray(d.records))
    throw new ImportError("This profile file is damaged.");
  return {
    format: PROFILE_FORMAT,
    exportedAt: String(d.exportedAt ?? ""),
    records: d.records,
  };
}

const isStr = (v: unknown): v is string => typeof v === "string" && v !== "";
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isDate = (v: unknown): v is string =>
  typeof v === "string" && !Number.isNaN(Date.parse(v));

/**
 * One record from a file, checked field by field. Anything the file can't be
 * trusted to get right is rebuilt here; unknown kinds, schemas and `ext` pass
 * through unchanged. Returns undefined for a record too broken to keep.
 */
function readRecord(raw: unknown): VaultRecord | undefined {
  if (!isObj(raw)) return undefined;
  const { id, kind, schema, policy, provenance } = raw;
  if (!isStr(id) || !isStr(kind) || !isStr(schema)) return undefined;
  if (!isObj(policy) || !isObj(provenance)) return undefined;
  if (raw.deleted || raw.body === undefined || raw.body === null)
    return undefined;
  if (!isStr(provenance.claim) || !isStr(provenance.by)) return undefined;

  const labels = Array.isArray(policy.labels)
    ? [...new Set(policy.labels.filter(isStr))]
    : [];
  const updatedAt = isDate(raw.updatedAt) ? raw.updatedAt : undefined;
  const createdAt = isDate(raw.createdAt) ? raw.createdAt : updatedAt;
  if (!updatedAt || !createdAt) return undefined;

  const record: VaultRecord = {
    id,
    rev:
      Number.isInteger(raw.rev) && (raw.rev as number) > 0
        ? (raw.rev as number)
        : 1,
    createdAt,
    updatedAt,
    kind,
    schema,
    mediaType: isStr(raw.mediaType) ? raw.mediaType : "application/json",
    body: structuredClone(raw.body),
    policy: {
      shareable: policy.shareable === true,
      confirmed: policy.confirmed === true,
      sensitivity: policy.sensitivity === "sensitive" ? "sensitive" : "normal",
      labels,
      ...(isDate(policy.expiresAt) ? { expiresAt: policy.expiresAt } : {}),
    },
    provenance: {
      claim: provenance.claim,
      by: provenance.by,
      at: isDate(provenance.at) ? provenance.at : createdAt,
    },
  };
  if (Array.isArray(raw.links)) {
    const links = raw.links.filter(
      (l): l is { rel: string; to: string } =>
        isObj(l) && isStr(l.rel) && isStr(l.to),
    );
    if (links.length) record.links = links.map(({ rel, to }) => ({ rel, to }));
  }
  if (isDate(raw.validFrom)) record.validFrom = raw.validFrom;
  if (isDate(raw.validUntil)) record.validUntil = raw.validUntil;
  if (isObj(raw.ext)) record.ext = structuredClone(raw.ext);
  return record;
}

export interface ImportOptions {
  /**
   * The unticked "Keep their sharing settings" (decision 2.2). Off: every new
   * item comes in private. On: items the file says the person stated keep
   * their sharing; the agent's suggestions still come back unconfirmed.
   */
  keepSharing: boolean;
  /** For `provenance.by`: "import:<file name>". */
  fileName: string;
  at?: string;
}

export interface ImportPlan {
  /** Items this device doesn't have yet. */
  added: VaultRecord[];
  /** Items this device has, where the file's copy is newer. */
  updated: VaultRecord[];
  /** Items this device already has as new or newer, or has deleted. */
  unchanged: number;
  /** Records too damaged to read. */
  damaged: number;
  /** New items the file marks as shareable: the count the review screen shows. */
  markedShareable: number;
}

const inferred = (r: VaultRecord) => r.provenance.claim === "inferred";

/**
 * Is the file's copy newer than this device's? More edits wins; with as many
 * edits, the later one. Revisions, not clocks, come first: a fresh install's
 * untouched copy of an item is always "later" than an export made before it,
 * but it has fewer edits than the copy the person changed.
 */
const newer = (file: VaultRecord, here: VaultRecord) =>
  file.rev !== here.rev
    ? file.rev > here.rev
    : Date.parse(file.updatedAt) > Date.parse(here.updatedAt);

/** Every label from the file is the file's, so none of them is pinned. */
const importedSources = (labels: string[]) =>
  Object.fromEntries(labels.map((l) => [l, "import" as LabelSource]));

/**
 * Works out what an import would change, without changing anything. The
 * rules (decision 2.2):
 *
 * - A file can't grant itself sharing. New items come in private unless the
 *   person ticks "Keep their sharing settings". Even then, whether an item
 *   was "stated by the person" is only the file's word, so the agent's
 *   suggestions come back unconfirmed whatever the file says.
 * - An item this device already has keeps this device's sharing: the person
 *   set it here. The file's newer content comes in; a label the file adds
 *   to an item that's shared here waits as a suggestion, the same rule as
 *   for the agent.
 * - Nothing deleted here comes back, and nothing newer here is overwritten
 *   (see `newer`).
 */
export function planImport(
  file: ProfileFile,
  existing: VaultRecord[],
  opts: ImportOptions,
): ImportPlan {
  const at = opts.at ?? new Date().toISOString();
  const by = `import:${opts.fileName}`;
  const here = new Map(existing.map((r) => [r.id, r]));
  const plan: ImportPlan = {
    added: [],
    updated: [],
    unchanged: 0,
    damaged: 0,
    markedShareable: 0,
  };
  const seen = new Set<string>();

  for (const raw of file.records) {
    const r = readRecord(raw);
    if (!r) {
      plan.damaged++;
      continue;
    }
    if (seen.has(r.id)) {
      plan.damaged++;
      continue;
    }
    seen.add(r.id);
    const local = here.get(r.id);

    if (!local) {
      const marked =
        r.policy.shareable &&
        !inferred(r) &&
        r.policy.sensitivity !== "sensitive";
      if (marked) plan.markedShareable++;
      plan.added.push({
        ...r,
        rev: 1,
        updatedAt: at,
        policy: {
          ...r.policy,
          shareable: opts.keepSharing && marked,
          confirmed: inferred(r) ? false : r.policy.confirmed,
          labelSources: importedSources(r.policy.labels),
        },
        provenance: { ...r.provenance, by },
      });
      continue;
    }

    if (local.deleted || !newer(r, local) || local.kind !== r.kind) {
      plan.unchanged++;
      continue;
    }
    plan.updated.push(merge(local, r, at));
  }
  return plan;
}

/** The file's newer copy of an item this device has, under this device's sharing. */
function merge(local: VaultRecord, r: VaultRecord, at: string): VaultRecord {
  const p = local.policy;
  const extra = r.policy.labels.filter((l) => !p.labels.includes(l));
  const sensitivity: VaultPolicy["sensitivity"] =
    p.sensitivity === "sensitive" || r.policy.sensitivity === "sensitive"
      ? "sensitive"
      : "normal";
  const shareable = sensitivity === "sensitive" ? false : p.shareable;
  // On an item shared here, a new label would let more apps see it: it waits.
  const labels = shareable ? p.labels : [...p.labels, ...extra];
  const suggested = shareable
    ? [...new Set([...(p.suggestedLabels ?? []), ...extra])]
    : (p.suggestedLabels ?? []).filter((l) => !labels.includes(l));
  const sources: Record<string, LabelSource> = {
    ...sourcesFor(p.labels, p.labelSources),
    ...(shareable ? {} : importedSources(extra)),
  };

  const policy: VaultPolicy = {
    shareable,
    confirmed: p.confirmed,
    sensitivity,
    labels,
    ...(Object.keys(sources).length ? { labelSources: sources } : {}),
    ...(suggested.length ? { suggestedLabels: suggested } : {}),
    ...(p.expiresAt ? { expiresAt: p.expiresAt } : {}),
  };
  const next: VaultRecord = {
    ...local,
    rev: local.rev + 1,
    updatedAt: at,
    schema: r.schema,
    mediaType: r.mediaType,
    body: r.body,
    policy,
  };
  if (r.links) next.links = r.links;
  if (r.validFrom) next.validFrom = r.validFrom;
  if (r.validUntil) next.validUntil = r.validUntil;
  if (r.ext) next.ext = { ...local.ext, ...r.ext };
  return next;
}

// ---- History: bf-history/1 ---------------------------------------------------

export interface HistoryExportOptions {
  compartment: string;
  /** ISO dates, inclusive. Absent: no limit. */
  from?: string;
  to?: string;
  at?: string;
}

export type HistoryLine =
  | {
      type: "header";
      format: typeof HISTORY_FORMAT;
      exportedAt: string;
      app: Pick<Compartment, "id" | "appId" | "name" | "installedAt"> & {
        removedAt?: string;
      };
      range: { from?: string; to?: string };
    }
  | ({ type: "thread" } & Omit<ThreadRecord, "state" | "deleted">)
  | ({ type: "message" } & Omit<MessageRecord, "deleted">);

const dayStart = (d: string) => Date.parse(`${d.slice(0, 10)}T00:00:00.000Z`);
const dayEnd = (d: string) => Date.parse(`${d.slice(0, 10)}T23:59:59.999Z`);

/**
 * One app's conversations as NDJSON: a header line, then each thread followed
 * by its messages. Messages and threads only (decision 2.3): no usage, audit
 * or permissions, and not the app's own saved state for a thread.
 */
export function exportHistory(
  snap: UserDataSnapshot,
  opts: HistoryExportOptions,
): string {
  const c = snap.log.compartments.find((x) => x.id === opts.compartment);
  if (!c) throw new Error("That app's history isn't here any more.");
  const from = opts.from ? dayStart(opts.from) : -Infinity;
  const to = opts.to ? dayEnd(opts.to) : Infinity;
  const inRange = (m: MessageRecord) => {
    const t = Date.parse(m.at);
    return t >= from && t <= to;
  };

  const lines: HistoryLine[] = [
    {
      type: "header",
      format: HISTORY_FORMAT,
      exportedAt: opts.at ?? new Date().toISOString(),
      app: {
        id: c.id,
        appId: c.appId,
        name: c.name,
        installedAt: c.installedAt,
        ...(c.removedAt ? { removedAt: c.removedAt } : {}),
      },
      range: {
        ...(opts.from ? { from: opts.from.slice(0, 10) } : {}),
        ...(opts.to ? { to: opts.to.slice(0, 10) } : {}),
      },
    },
  ];
  const threads = snap.log.threads
    .filter((t) => t.compartment === c.id && !t.deleted)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (const t of threads) {
    const messages = snap.log.messages
      .filter(
        (m) => m.threadId === t.id && m.compartment === c.id && !m.deleted,
      )
      .filter(inRange)
      .sort((a, b) => a.at.localeCompare(b.at));
    if (!messages.length) continue;
    const { state: _appState, deleted: _d, ...thread } = t;
    lines.push({ type: "thread", ...thread });
    for (const { deleted: _m, ...m } of messages)
      lines.push({ type: "message", ...m });
  }
  return lines.map((l) => JSON.stringify(l)).join("\n") + "\n";
}

/** How many messages an export with these options would hold. */
export function historyMessageCount(
  snap: UserDataSnapshot,
  opts: HistoryExportOptions,
): number {
  return exportHistory(snap, opts)
    .trimEnd()
    .split("\n")
    .filter((l) => l.startsWith('{"type":"message"')).length;
}

// ---- Passphrase encryption ---------------------------------------------------
// Compact JWE with PBES2-HS512+A256KW and A256GCM (decision 2.1). It needs no
// keys from Phase 3: the passphrase is the key. There's no way back from a
// forgotten passphrase, and the export screen says so.

const ALG = "PBES2-HS512+A256KW";
const ENC = "A256GCM";
/** PBKDF2 iterations. jose's default (2048) is far too low for a passphrase. */
const P2C = 600_000;
const enc = new TextEncoder();

/** What's inside, in the protected header, so a reader knows before decrypting. */
export type Content = typeof PROFILE_FORMAT | typeof HISTORY_FORMAT;

export async function encryptWithPassphrase(
  text: string,
  passphrase: string,
  content: Content,
): Promise<string> {
  if (!passphrase) throw new Error("A passphrase is needed.");
  return new CompactEncrypt(enc.encode(text))
    .setProtectedHeader({ alg: ALG, enc: ENC, cty: content })
    .setKeyManagementParameters({ p2c: P2C })
    .encrypt(enc.encode(passphrase));
}

const COMPACT_JWE = /^[\w-]+\.[\w-]*\.[\w-]+\.[\w-]+\.[\w-]+$/;

/** Is this file an encrypted export? */
export const isEncrypted = (text: string) => COMPACT_JWE.test(text.trim());

/** Throws ImportError on a wrong passphrase or a damaged file. */
export async function decryptWithPassphrase(
  jwe: string,
  passphrase: string,
): Promise<string> {
  try {
    const { plaintext } = await compactDecrypt(
      jwe.trim(),
      enc.encode(passphrase),
      {
        keyManagementAlgorithms: [ALG],
        contentEncryptionAlgorithms: [ENC],
        // Ours use P2C; a file asking for far more is refused rather than run.
        maxPBES2Count: P2C * 2,
      },
    );
    return new TextDecoder().decode(plaintext);
  } catch {
    throw new ImportError(
      "That passphrase doesn't open this file, or the file is damaged.",
    );
  }
}

// ---- Shared ------------------------------------------------------------------

/** For file names: 2026-12-17. */
export const dateStamp = (at = new Date()) => at.toISOString().slice(0, 10);
