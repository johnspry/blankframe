// Local-first store (spec §13): everything user-owned lives in IndexedDB on
// this device. Nothing here is sent to the host server.
//
// Phase 1 (docs/data-architecture.md) splits it into three databases:
//   <name>-vault    the Profile Vault: profile, preferences, memories
//   <name>-history  the Interaction Log: one compartment per install
//   <name>          settings and other small values (out of scope for now)
// This class keeps the interface the host was written against and translates
// to the new records underneath (lib/data/legacy.ts).

import { openDB, type IDBPDatabase } from "idb";
import type { AppDescriptor } from "@/lib/bf/manifest";
import type { MemoryItem, Preference, Profile } from "@/lib/bf/context";
import type { SignatureStatus } from "@/lib/bf/card-signature";
import {
  DeviceKeyUnlock,
  KeyRing,
  type KeyStore,
  type UnlockProvider,
} from "@/lib/crypto/keys";
import { HistoryStore } from "@/lib/data/history-store";
import { VaultStore } from "@/lib/data/vault-store";
import { sortableId } from "@/lib/data/ids";
import { createRecord, type RecordEdit } from "@/lib/data/ops";
import * as legacy from "@/lib/data/legacy";
import {
  ASSISTANT,
  FIRST_REV,
  SCHEMA,
  type Compartment,
  type Retention,
  type TextBody,
  type UserDataSnapshot,
  type VaultRecord,
} from "@/lib/data/records";

export interface InstalledApp {
  id: string;
  descriptor: AppDescriptor;
  installedAt: string;
  transcriptsEnabled: boolean;
  analysisEnabled: boolean;
  signature: SignatureStatus;
  /** Browser-hosted apps only: the user's per-app model choice (spec §12.1). */
  modelOverride?: string;
  /** Anonymous per-install subject, for apps that need no account (spec §10.1). */
  installSubject: string;
}

export interface Grant {
  appId: string;
  scope: string;
  grantedAt: string;
  expiresAt?: string;
  duration: "once" | "session" | "until-revoked";
  grantedVia: "install" | "runtime" | "assistant";
}

export type AuditKind =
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

export interface AuditEntry {
  id?: string;
  at: string;
  appId: string;
  kind: AuditKind;
  scope?: string;
  detail?: string;
}

export interface Thread {
  id: string;
  appId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  lastState?: unknown;
}

export interface StoredMessage {
  id?: string;
  threadId: string;
  appId: string;
  role: "user" | "assistant";
  text: string;
  at: string;
}

export interface UsageSession {
  id?: string;
  appId: string;
  start: number;
  end: number;
}

export interface Settings {
  accent: string;
  colorScheme: "light" | "dark";
  /** Proof-of-concept labels and suggestions on every service. */
  demoGuides: boolean;
  modelProxyEnabled: boolean;
  assistantModel: string;
  analysisEnabled: boolean;
  silenceTimeoutSec: number;
  hiddenTimeoutSec: number;
  reducedMotion: boolean;
  textScale: number;
}

export const DEFAULT_SETTINGS: Settings = {
  accent: "blue",
  colorScheme: "light",
  demoGuides: true,
  modelProxyEnabled: false,
  assistantModel: "mock:scripted",
  analysisEnabled: true,
  silenceTimeoutSec: 60,
  hiddenTimeoutSec: 30,
  reducedMotion: false,
  textScale: 1,
};

export interface AssistantMessage {
  id?: string;
  role: "user" | "assistant";
  text: string;
  at: string;
}

const DB_NAME = "blankframe";
/**
 * v1 held everything; v2 keeps only `kv` and the data moves to the new
 * databases; v3 adds `keys`: the device key and the wrapped Root Key (Phase 3).
 */
const DB_VERSION = 3;
const LEGACY_STORES = [
  "apps",
  "grants",
  "audit",
  "threads",
  "messages",
  "memory",
  "preferences",
  "usage",
  "assistant",
] as const;

export class HostStore {
  private constructor(
    private db: IDBPDatabase,
    private keyRing: KeyRing,
    readonly vault: VaultStore,
    readonly history: HistoryStore,
  ) {}

  /**
   * Opens the stores, unlocked. By default the device key unlocks
   * automatically (decision 3.2); tests pass another method.
   */
  static async open(
    name = DB_NAME,
    opts: { unlock?: (keys: KeyStore) => UnlockProvider } = {},
  ): Promise<HostStore> {
    const db = await openDB(name, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
        if (!db.objectStoreNames.contains("keys")) db.createObjectStore("keys");
      },
    });
    const keys: KeyStore = {
      get: async (k) => (await db.get("keys", k)) as never,
      set: async (k, v) => {
        await db.put("keys", v, k);
      },
    };
    const keyRing = await KeyRing.unlock(
      keys,
      (opts.unlock ?? ((k) => new DeviceKeyUnlock(k)))(keys),
    );
    const store = new HostStore(
      db,
      keyRing,
      await VaultStore.open(`${name}-vault`, keyRing),
      await HistoryStore.open(`${name}-history`, keyRing),
    );
    await store.history.mergeDuplicates();
    await store.migrateV1();
    await store.history.prune();
    return store;
  }

  close() {
    this.keyRing.lock();
    this.db.close();
    this.vault.close();
    this.history.close();
  }

  /** While locked, nothing in the vault or the log can be read or written. */
  get locked() {
    return this.keyRing.locked;
  }
  /** Forgets every key in use (Phase 6 offers this as "lock when I close BlankFrame"). */
  lock() {
    this.keyRing.lock();
  }
  unlock(method: UnlockProvider) {
    return this.keyRing.unlock(method);
  }

  /** Everything, as plain records: for the "Your data" panel and export. */
  async snapshot(): Promise<UserDataSnapshot> {
    return {
      vault: { records: await this.vault.all() },
      log: await this.history.snapshot(),
    };
  }

  // ---- Apps (installed apps are compartments, decision 1.1) -----------------

  async listApps(): Promise<InstalledApp[]> {
    return (await this.history.compartments())
      .sort((a, b) => a.installedAt.localeCompare(b.installedAt))
      .flatMap((c) => legacy.appFromCompartment(c) ?? []);
  }
  async getApp(id: string) {
    const c = await this.history.activeFor(id);
    return c && legacy.appFromCompartment(c);
  }
  /**
   * Updates the current install, or starts a new compartment (decision 1.2).
   * A compartment opened before install (a refused request, a late write after
   * removal) is adopted empty, so nothing carries into the new install.
   * `transcripts: "keep"` leaves the saving setting alone, for updates that
   * only refresh the app's card and might be working from a stale copy.
   */
  async putApp(
    app: InstalledApp,
    opts: { transcripts?: "apply" | "keep" } = {},
  ) {
    const c = await this.history.ensure(app.id);
    if (!c.install) {
      for (const e of await this.history.events(c.id))
        await this.history.deleteEvent(e.id);
      await this.history.deleteTranscripts(c.id);
    }
    const next = legacy.compartmentWithApp(c, app);
    if (c.install && opts.transcripts === "keep") next.retention = c.retention;
    await this.history.putCompartment(next);
  }

  /** Set during the v1 migration, which also copies history of removed apps. */
  private migrating = false;

  /**
   * Where an app's conversations and usage go: its installed compartment, or
   * the assistant's. Nothing is written for an app that isn't installed, so a
   * late write after removal can't leave history the person can't see.
   */
  private async historyFor(appId: string): Promise<Compartment | undefined> {
    if (appId === ASSISTANT.appId || this.migrating)
      return this.history.ensure(appId);
    const c = await this.history.activeFor(appId);
    return c?.install ? c : undefined;
  }

  /**
   * Removal (spec §15.2): grants always go. With `deleteTranscripts` the whole
   * compartment goes, its audit too (decision 1.3); otherwise the history stays
   * under the old install and a reinstall starts a new one.
   */
  async removeApp(id: string, deleteTranscripts: boolean) {
    const c = await this.history.activeFor(id);
    if (!c) return;
    if (deleteTranscripts) {
      await this.history.removeCompartment(c.id);
      return;
    }
    for (const e of await this.history.events(c.id)) {
      if (e.kind === "grant") await this.history.deleteEvent(e.id);
    }
    await this.appendAudit({
      appId: id,
      kind: "remove",
      detail: "transcripts kept",
    });
    const at = new Date().toISOString();
    await this.history.putCompartment({
      ...c,
      rev: c.rev + 1,
      updatedAt: at,
      removedAt: at,
      install: undefined,
    });
  }

  // ---- Grants ---------------------------------------------------------------

  async listGrants(appId?: string): Promise<Grant[]> {
    const compartments = appId
      ? [await this.history.activeFor(appId)].filter((c) => c !== undefined)
      : (await this.history.compartments()).filter((c) => !c.removedAt);
    const out: Grant[] = [];
    for (const c of compartments) {
      for (const e of await this.history.events(c.id)) {
        if (e.kind === "grant") out.push(legacy.grantFromEvent(e, c.appId));
      }
    }
    return out;
  }
  async putGrant(grant: Grant) {
    const c = await this.history.ensure(grant.appId);
    await this.history.putEvent(legacy.eventFromGrant(grant, c.id));
  }
  async deleteGrant(appId: string, scope: string) {
    const c = await this.history.activeFor(appId);
    if (c) await this.history.deleteEvent(legacy.grantEventId(c.id, scope));
  }

  // ---- Audit (append-only; it goes only with its compartment) ---------------

  async appendAudit(
    entry: Omit<AuditEntry, "id" | "at"> & { at?: string },
    n?: number,
  ) {
    const c = await this.history.ensure(entry.appId);
    const at = entry.at ?? new Date().toISOString();
    await this.history.putEvent({
      id:
        n === undefined
          ? sortableId("ev")
          : sortableId("ev", Date.parse(at), n),
      kind: "audit",
      compartment: c.id,
      at,
      action: entry.kind,
      ...(entry.scope !== undefined && { scope: entry.scope }),
      ...(entry.detail !== undefined && { detail: entry.detail }),
    });
  }
  async listAudit(appId?: string): Promise<AuditEntry[]> {
    const compartments = appId
      ? [await this.history.activeFor(appId)].filter((c) => c !== undefined)
      : await this.history.compartments();
    const out: AuditEntry[] = [];
    for (const c of compartments) {
      for (const e of await this.history.events(c.id)) {
        if (e.kind === "audit") out.push(legacy.auditFromEvent(e, c.appId));
      }
    }
    return out.sort((a, b) => (a.id! < b.id! ? -1 : 1));
  }

  // ---- Threads and transcripts ----------------------------------------------

  /**
   * A thread from an earlier install of the same app reads as another app's,
   * so a reinstall can't pick up the old conversation (decision 1.2).
   */
  async getThread(id: string): Promise<Thread | undefined> {
    const t = await this.history.thread(id);
    // The agent's thread id is reserved, even before it exists.
    if (!t && id === ASSISTANT.thread)
      return {
        id,
        appId: ASSISTANT.appId,
        title: "",
        createdAt: "",
        updatedAt: "",
      };
    if (!t) return undefined;
    const c = await this.history.compartment(t.compartment);
    const active = c && (await this.history.activeFor(c.appId));
    const appId =
      c && active?.id === c.id ? c.appId : `${c?.appId ?? "?"}#earlier-install`;
    return legacy.threadFromRecord(t, appId);
  }
  /** Refuses a thread that belongs elsewhere; ignored when saving is off. */
  async putThread(thread: Thread) {
    const c = await this.historyFor(thread.appId);
    if (!c || c.retention.kind === "off") return;
    const existing = await this.ownThread(thread.id, c.id);
    await this.history.putThread(
      legacy.recordFromThread(thread, c.id, existing),
    );
  }

  /** The thread if it's this compartment's (or new); throws if it's another's. */
  private async ownThread(threadId: string, compartment: string) {
    const existing = await this.history.thread(threadId);
    const reserved =
      threadId === ASSISTANT.thread && compartment !== ASSISTANT.compartment;
    if (reserved || (existing && existing.compartment !== compartment)) {
      throw new Error("That thread belongs to another app.");
    }
    return existing;
  }
  async listThreads(appId: string): Promise<Thread[]> {
    const c = await this.history.activeFor(appId);
    if (!c) return [];
    return (await this.history.threads(c.id)).map((t) =>
      legacy.threadFromRecord(t, appId),
    );
  }
  /**
   * Ignored when the app's history is set to "Don't save", or the app isn't
   * installed. Throws for a thread that belongs to another app or the agent.
   */
  async addMessage(msg: Omit<StoredMessage, "id">, n?: number, prefix = "msg") {
    const c = await this.historyFor(msg.appId);
    if (!c || c.retention.kind === "off") return;
    await this.ownThread(msg.threadId, c.id);
    await this.history.addMessage({
      id:
        n === undefined
          ? sortableId(prefix)
          : sortableId(prefix, Date.parse(msg.at), n),
      rev: FIRST_REV,
      createdAt: msg.at,
      updatedAt: msg.at,
      compartment: c.id,
      threadId: msg.threadId,
      role: msg.role,
      text: msg.text,
      at: msg.at,
    });
  }
  /** Only messages filed in the thread's own compartment. */
  async listMessages(threadId: string): Promise<StoredMessage[]> {
    const t = await this.history.thread(threadId);
    if (!t) return [];
    const c = await this.history.compartment(t.compartment);
    return (await this.history.messages(threadId))
      .filter((m) => m.compartment === t.compartment)
      .map((m) => legacy.messageFromRecord(m, c?.appId ?? ""));
  }
  async listAppMessages(appId: string): Promise<StoredMessage[]> {
    const c = await this.history.activeFor(appId);
    if (!c) return [];
    return (await this.history.compartmentMessages(c.id)).map((m) =>
      legacy.messageFromRecord(m, appId),
    );
  }
  async deleteAppTranscripts(appId: string) {
    const c = await this.history.activeFor(appId);
    if (c) await this.history.deleteTranscripts(c.id);
  }

  // ---- Memory and preferences (the vault) -----------------------------------

  async listMemory(): Promise<MemoryItem[]> {
    return (await this.vault.list("memory")).flatMap(
      (r) => legacy.memoryFromRecord(r) ?? [],
    );
  }
  async putMemory(item: MemoryItem) {
    await this.vault.put(
      legacy.recordFromMemory(item, await this.vault.get(item.id)),
    );
  }
  /** Leaves a tombstone, so a backup or import can't bring it back. */
  deleteMemory(id: string) {
    return this.vault.remove(id);
  }
  async listPreferences(): Promise<(Preference & { id: string })[]> {
    return (await this.vault.list("preference")).flatMap(
      (r) => legacy.preferenceFromRecord(r) ?? [],
    );
  }
  async putPreference(p: Preference & { id: string }) {
    await this.vault.put(
      legacy.recordFromPreference(p, await this.vault.get(p.id)),
    );
  }

  /** A memory the assistant suggested: private and unconfirmed, with where it came from. */
  async addSuggestedMemory(s: {
    id: string;
    topic: string;
    text: string;
    by: string;
    appId?: string;
  }) {
    const c = s.appId ? await this.history.activeFor(s.appId) : undefined;
    const at = new Date().toISOString();
    await this.vault.put(
      createRecord<TextBody>({
        id: s.id,
        kind: "memory",
        schema: SCHEMA.memoryNote,
        body: { text: s.text },
        provenance: {
          claim: "inferred",
          by: s.by,
          at,
          ...(c && { sources: [{ compartment: c.id }] }),
        },
        policy: {
          labels: [s.topic],
          labelSources: { [s.topic]: "agent" },
          shareable: false,
          confirmed: false,
        },
        at,
      }),
    );
  }

  /** Any vault edit from lib/data/ops, with a new revision. */
  updateRecord(id: string, edit: RecordEdit): Promise<VaultRecord | undefined> {
    return this.vault.update(id, edit);
  }
  /** Writes what an import adds and updates (lib/data/portable.ts). Returns how many it wrote. */
  async importRecords(records: VaultRecord[]): Promise<number> {
    let written = 0;
    for (const r of records) if (await this.vault.putIfNewer(r)) written++;
    return written;
  }

  // ---- Interaction Log, by compartment (the "Your data" panel) ---------------

  setRetention(compartment: string, retention: Retention) {
    return this.history.setRetention(compartment, retention);
  }
  deleteThread(id: string) {
    return this.history.deleteThread(id);
  }
  /** Removes a compartment that isn't an installed app's (removed apps, the assistant). */
  removeCompartment(id: string) {
    return this.history.removeCompartment(id);
  }
  compartment(id: string): Promise<Compartment | undefined> {
    return this.history.compartment(id);
  }

  // ---- Usage ----------------------------------------------------------------

  async addUsage(session: Omit<UsageSession, "id">, n?: number) {
    const c = await this.historyFor(session.appId);
    if (!c) return;
    await this.history.putEvent({
      id:
        n === undefined
          ? sortableId("use")
          : sortableId("use", session.start, n),
      kind: "usage",
      compartment: c.id,
      start: new Date(session.start).toISOString(),
      end: new Date(session.end).toISOString(),
    });
  }
  async listUsage(appId?: string): Promise<UsageSession[]> {
    const compartments = appId
      ? [await this.history.activeFor(appId)].filter((c) => c !== undefined)
      : await this.history.compartments();
    const out: UsageSession[] = [];
    for (const c of compartments) {
      for (const e of await this.history.events(c.id)) {
        if (e.kind === "usage") out.push(legacy.usageFromEvent(e, c.appId));
      }
    }
    return out;
  }

  // ---- BlankFrame assistant conversation (its own compartment) ---------------

  async addAssistantMessage(m: AssistantMessage, n?: number) {
    const c = await this.history.ensure(ASSISTANT.appId);
    if (c.retention.kind === "off") return;
    if (!(await this.history.thread(ASSISTANT.thread))) {
      await this.history.putThread({
        id: ASSISTANT.thread,
        rev: FIRST_REV,
        createdAt: m.at,
        updatedAt: m.at,
        compartment: c.id,
        title: "Conversation with your agent",
      });
    }
    await this.addMessage(
      {
        threadId: ASSISTANT.thread,
        appId: ASSISTANT.appId,
        role: m.role,
        text: m.text,
        at: m.at,
      },
      n,
      "amsg",
    );
  }
  async listAssistantMessages(): Promise<AssistantMessage[]> {
    return (await this.history.messages(ASSISTANT.thread))
      .filter((m) => m.compartment === ASSISTANT.compartment)
      .map(({ id, role, text, at }) => ({ id, role, text, at }));
  }

  // ---- Key/value: settings, account (profile moved to the vault) ------------

  async getSettings(): Promise<Settings> {
    return {
      ...DEFAULT_SETTINGS,
      ...((await this.db.get("kv", "settings")) as
        | Partial<Settings>
        | undefined),
    };
  }
  async setSettings(patch: Partial<Settings>): Promise<Settings> {
    const next = { ...(await this.getSettings()), ...patch };
    await this.db.put("kv", next, "settings");
    return next;
  }
  async getProfile(): Promise<Profile> {
    return legacy.profileFromRecord(await this.vault.get(legacy.PROFILE_ID));
  }
  /** What apps may receive: nothing if the profile record isn't shareable. */
  async getShareableProfile(): Promise<Profile> {
    return legacy.shareableProfileFromRecord(
      await this.vault.get(legacy.PROFILE_ID),
    );
  }
  async setProfile(p: Profile) {
    await this.vault.put(
      legacy.recordFromProfile(p, await this.vault.get(legacy.PROFILE_ID)),
    );
  }
  async getKv<T>(key: string): Promise<T | undefined> {
    return (await this.db.get("kv", key)) as T | undefined;
  }
  async setKv(key: string, value: unknown) {
    await this.db.put("kv", value, key);
  }

  // ---- Migration from the single v1 database --------------------------------

  /**
   * Copies v1 data into the vault and the log, then empties the old stores.
   * Ids are derived from the old ones, so a run cut short can run again.
   */
  private async migrateV1() {
    const present = LEGACY_STORES.filter((s) =>
      this.db.objectStoreNames.contains(s),
    );
    if (!present.length || (await this.getKv("phase1Migrated"))) return;
    const all = async <T>(store: string) =>
      present.includes(store as never)
        ? ((await this.db.getAll(store)) as T[])
        : [];

    this.migrating = true;
    try {
      await this.copyV1(all);
    } finally {
      this.migrating = false;
    }

    const tx = this.db.transaction([...present, "kv"], "readwrite");
    for (const s of present) await tx.objectStore(s).clear();
    await tx.objectStore("kv").delete("profile");
    await tx.objectStore("kv").put(true, "phase1Migrated");
    await tx.done;
  }

  private async copyV1(all: <T>(store: string) => Promise<T[]>) {
    const profile = await this.getKv<Profile>("profile");
    if (profile) await this.setProfile(profile);
    for (const m of await all<MemoryItem>("memory")) await this.putMemory(m);
    for (const p of await all<Preference & { id: string }>("preferences"))
      await this.putPreference(p);

    for (const a of await all<InstalledApp>("apps")) await this.putApp(a);
    for (const g of await all<Grant>("grants")) await this.putGrant(g);
    for (const e of await all<AuditEntry & { id: number }>("audit"))
      await this.appendAudit(e, e.id);
    for (const t of await all<Thread>("threads")) await this.putThread(t);
    for (const m of await all<StoredMessage & { id: number }>("messages")) {
      await this.addMessage(
        {
          threadId: m.threadId,
          appId: m.appId,
          role: m.role,
          text: m.text,
          at: m.at,
        },
        m.id,
      );
    }
    for (const u of await all<UsageSession & { id: number }>("usage")) {
      await this.addUsage({ appId: u.appId, start: u.start, end: u.end }, u.id);
    }
    for (const m of await all<AssistantMessage & { id: number }>("assistant"))
      await this.addAssistantMessage(m, m.id);

    // History of apps that were removed before: kept, under a removed install.
    const at = new Date().toISOString();
    for (const c of await this.history.compartments()) {
      if (!c.install && c.appId !== ASSISTANT.appId && !c.removedAt) {
        // A removed app holds no permissions.
        for (const e of await this.history.events(c.id)) {
          if (e.kind === "grant") await this.history.deleteEvent(e.id);
        }
        await this.history.putCompartment({ ...c, removedAt: at });
      }
    }
  }
}
