// The Interaction Log on this device (Phases 1 and 3). Everything is filed
// under a compartment: one per install, plus one for the BlankFrame assistant
// (decision 1.2). Removing an app's history removes its compartment and
// everything in it, audit included (decision 1.3).
//
// Each compartment has its own random key, wrapped by the History Root Key
// and kept in the `keys` store. Its records (the compartment itself, threads,
// messages and events) are sealed with it. Removing the compartment deletes
// its rows and its key together. A row shows only a hash of the id, the
// compartment and the revision (decision 3.3); finding a thread's messages or
// an app's compartment happens on the opened records, in memory.
//
// Changes run one at a time under a lock shared with other tabs, because a
// transaction can't stay open across encryption (lib/crypto/exclusive.ts).

import { openDB, type IDBPDatabase } from "idb";
import { exclusive } from "@/lib/crypto/exclusive";
import type { KeyRing } from "@/lib/crypto/keys";
import type { SealedRow } from "@/lib/crypto/seal";
import { SealedTable } from "@/lib/crypto/table";
import { randomId } from "./ids";
import {
  ASSISTANT,
  DEFAULT_RETENTION,
  FIRST_REV,
  type Compartment,
  type InteractionEvent,
  type InteractionLog,
  type MessageRecord,
  type Retention,
  type ThreadRecord,
} from "./records";

/** v1 (Phase 1) held plain records; v2 holds sealed rows. */
const VERSION = 2;
const LOG_STORES = ["threads", "messages", "events"] as const;
const SEALED_STORES = ["compartments", ...LOG_STORES] as const;

interface KeyRow {
  compartment: string;
  wrapped: ArrayBuffer;
}

const now = () => new Date().toISOString();
const byId = <T extends { id: string }>(a: T, b: T) =>
  a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

export class HistoryStore {
  private compartmentsT: SealedTable<Compartment>;
  private threadsT: SealedTable<ThreadRecord>;
  private messagesT: SealedTable<MessageRecord>;
  private eventsT: SealedTable<InteractionEvent>;

  private constructor(
    private db: IDBPDatabase,
    private name: string,
    private keys: KeyRing,
  ) {
    const common = {
      domain: "history" as const,
      idKey: () => keys.historyIdKey,
      sealKey: (c: string | undefined) => this.keyFor(c),
    };
    this.compartmentsT = new SealedTable<Compartment>(db, {
      ...common,
      store: "compartments",
      compartmentOf: (c) => c.id,
      revOf: (c) => c.rev,
    });
    this.threadsT = new SealedTable<ThreadRecord>(db, {
      ...common,
      store: "threads",
      compartmentOf: (t) => t.compartment,
      revOf: (t) => t.rev,
    });
    this.messagesT = new SealedTable<MessageRecord>(db, {
      ...common,
      store: "messages",
      compartmentOf: (m) => m.compartment,
      revOf: (m) => m.rev,
    });
    this.eventsT = new SealedTable<InteractionEvent>(db, {
      ...common,
      store: "events",
      compartmentOf: (e) => e.compartment,
    });
  }

  static async open(name: string, keys: KeyRing): Promise<HistoryStore> {
    const db = await openDB(name, VERSION, {
      upgrade(db, from, _to, tx) {
        // Phase 1's plain records wait in "plain_*" until they're sealed.
        if (from === 1)
          for (const s of SEALED_STORES) tx.objectStore(s).name = `plain_${s}`;
        for (const s of SEALED_STORES)
          db.createObjectStore(s, { keyPath: "key" }).createIndex(
            "byCompartment",
            "compartment",
          );
        db.createObjectStore("keys", { keyPath: "compartment" });
      },
    });
    const store = new HistoryStore(db, name, keys);
    await store.sealPlain();
    return store;
  }

  close() {
    this.db.close();
  }

  private change<T>(fn: () => Promise<T>) {
    return exclusive(`${this.name}:write`, fn);
  }

  private async keyFor(compartment: string | undefined) {
    if (!compartment) throw new Error("History records need a compartment.");
    const row = (await this.db.get("keys", compartment)) as KeyRow | undefined;
    return this.keys.compartmentKey(compartment, row?.wrapped);
  }

  private table(name: (typeof SEALED_STORES)[number]) {
    return {
      compartments: this.compartmentsT,
      threads: this.threadsT,
      messages: this.messagesT,
      events: this.eventsT,
    }[name] as unknown as SealedTable<{ id: string; compartment?: string }>;
  }

  /** Seals what Phase 1 stored in plain form, then empties the plain stores. */
  private async sealPlain() {
    if (!this.db.objectStoreNames.contains("plain_compartments")) return;
    await this.change(async () => {
      const plain = (s: string) => this.db.getAll(`plain_${s}`);
      const compartments = (await plain("compartments")) as Compartment[];
      if (
        !compartments.length &&
        !(await this.db.count("plain_messages")) &&
        !(await this.db.count("plain_events"))
      )
        return;
      const keyRows: KeyRow[] = [];
      const rows: [string, SealedRow][] = [];
      const known = new Set(compartments.map((c) => c.id));
      for (const c of compartments) {
        keyRows.push({
          compartment: c.id,
          wrapped: await this.keys.newCompartmentKey(c.id),
        });
        rows.push(["compartments", await this.compartmentsT.seal(c)]);
      }
      for (const s of LOG_STORES) {
        for (const r of (await plain(s)) as {
          id: string;
          compartment: string;
        }[]) {
          // Records of a compartment that no longer exists couldn't be seen; they stay behind.
          if (!known.has(r.compartment)) continue;
          rows.push([s, await this.table(s).seal(r)]);
        }
      }
      const tx = this.db.transaction(
        ["keys", ...SEALED_STORES, ...SEALED_STORES.map((s) => `plain_${s}`)],
        "readwrite",
      );
      for (const k of keyRows) await tx.objectStore("keys").put(k);
      for (const [s, row] of rows) await tx.objectStore(s).put(row);
      for (const s of SEALED_STORES) await tx.objectStore(`plain_${s}`).clear();
      await tx.done;
    });
  }

  // ---- Compartments ---------------------------------------------------------

  async compartments() {
    return (await this.compartmentsT.all()).sort(byId);
  }
  compartment(id: string) {
    return this.compartmentsT.get(id);
  }

  private static latestActive(all: Compartment[], appId: string) {
    return all
      .filter((c) => c.appId === appId && !c.removedAt)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .at(-1);
  }

  /** The compartment for the app as installed now. Removed installs don't count. */
  async activeFor(appId: string): Promise<Compartment | undefined> {
    if (appId === ASSISTANT.appId)
      return this.compartment(ASSISTANT.compartment);
    return HistoryStore.latestActive(await this.compartments(), appId);
  }

  /**
   * The active compartment for an app, created with its own key if there isn't
   * one yet. Looking and creating happen as one change, so two callers at once
   * (two tabs, or React running start-up twice in development) get the same one.
   */
  ensure(appId: string): Promise<Compartment> {
    return this.change(async () => {
      const existing = await this.activeFor(appId);
      if (existing) return existing;
      const assistant = appId === ASSISTANT.appId;
      const at = now();
      const c: Compartment = {
        id: assistant ? ASSISTANT.compartment : randomId("cmp"),
        rev: FIRST_REV,
        createdAt: at,
        updatedAt: at,
        appId,
        name: assistant ? "Your agent" : nameFromOrigin(appId),
        installedAt: at,
        retention: DEFAULT_RETENTION,
      };
      await this.writeNew(c);
      return c;
    });
  }

  /** A new compartment and its new key, written together. Call under `change`. */
  private async writeNew(c: Compartment) {
    const wrapped = await this.keys.newCompartmentKey(c.id);
    const row = await this.compartmentsT.seal(c);
    const tx = this.db.transaction(["keys", "compartments"], "readwrite");
    await tx.objectStore("keys").put({ compartment: c.id, wrapped });
    await tx.objectStore("compartments").put(row);
    await tx.done;
  }

  /**
   * Repairs a log where one app ended up with more than one active compartment
   * (possible before `ensure` was a single transaction). The oldest is kept;
   * everything in the others moves into it, sealed again with its key.
   */
  mergeDuplicates() {
    return this.change(async () => {
      const byApp = new Map<string, Compartment[]>();
      for (const c of await this.compartments()) {
        if (c.removedAt) continue;
        byApp.set(c.appId, [...(byApp.get(c.appId) ?? []), c]);
      }
      for (const group of byApp.values()) {
        if (group.length < 2) continue;
        group.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        const keep = group[0];
        // The install details from the latest write are the current ones.
        const latest = group.reduce((a, b) =>
          b.updatedAt > a.updatedAt ? b : a,
        );
        await this.compartmentsT.put({
          ...keep,
          install: latest.install ?? keep.install,
          retention: latest.retention,
          name: latest.name,
          rev: keep.rev + 1,
          updatedAt: now(),
        });
        for (const dup of group.slice(1)) {
          const events = await this.eventsT.inCompartment(dup.id);
          const held = new Map(
            (await this.eventsT.inCompartment(keep.id)).map((e) => [e.id, e]),
          );
          for (const s of LOG_STORES) {
            const t = this.table(s);
            const records =
              s === "events" ? events : await t.inCompartment(dup.id);
            for (const r of records) {
              const moved: Record<string, unknown> = {
                ...r,
                compartment: keep.id,
              };
              if (moved.kind === "grant") {
                // Grant ids name their compartment. The newer grant wins.
                await t.delete(r.id);
                moved.id = `grant:${keep.id}:${String(moved.scope)}`;
                const h = held.get(String(moved.id)) as
                  | { grantedAt?: string }
                  | undefined;
                if (h && (h.grantedAt ?? "") >= String(moved.grantedAt))
                  continue;
              }
              await t.put(moved as { id: string });
            }
          }
          await this.dropCompartment(dup.id);
        }
      }
    });
  }

  /** Writes a compartment. A new one gets its own key, written with it. */
  putCompartment(c: Compartment) {
    return this.change(async () => {
      if (await this.db.get("keys", c.id)) await this.compartmentsT.put(c);
      else await this.writeNew(c);
    });
  }

  async setRetention(id: string, retention: Retention) {
    const changed = await this.change(async () => {
      const c = await this.compartment(id);
      if (!c) return false;
      await this.compartmentsT.put({
        ...c,
        retention,
        rev: c.rev + 1,
        updatedAt: now(),
      });
      return true;
    });
    if (!changed) return;
    if (retention.kind === "off") await this.deleteTranscripts(id);
    else await this.prune();
  }

  /** The whole compartment goes: conversations, usage, grants, audit, and its key. */
  removeCompartment(id: string) {
    return this.change(() => this.dropCompartment(id));
  }

  /** Deletes a compartment's rows and its key in one transaction. Call under `change`. */
  private async dropCompartment(id: string) {
    const rowKey = await this.compartmentsT.rowKey(id);
    const tx = this.db.transaction(["keys", ...SEALED_STORES], "readwrite");
    for (const s of SEALED_STORES) {
      const store = tx.objectStore(s);
      for (const key of await store.index("byCompartment").getAllKeys(id))
        await store.delete(key);
    }
    await tx.objectStore("compartments").delete(rowKey);
    await tx.objectStore("keys").delete(id);
    await tx.done;
    this.keys.forgetCompartment(id);
  }

  // ---- Threads and messages -------------------------------------------------

  thread(id: string) {
    return this.threadsT.get(id);
  }
  async threads(compartment: string) {
    return (await this.threadsT.inCompartment(compartment)).sort(byId);
  }
  putThread(t: ThreadRecord) {
    return this.change(() => this.threadsT.put(t));
  }

  /** In the order they were written (ids sort by time). */
  async messages(threadId: string) {
    const t = await this.thread(threadId);
    const pool = t
      ? await this.messagesT.inCompartment(t.compartment)
      : await this.messagesT.all();
    return pool.filter((m) => m.threadId === threadId).sort(byId);
  }
  async compartmentMessages(compartment: string) {
    return (await this.messagesT.inCompartment(compartment)).sort(byId);
  }
  addMessage(m: MessageRecord) {
    return this.change(() => this.messagesT.put(m));
  }

  /** Deletes rows by id in one transaction. Call under `change`. */
  private async deleteRows(
    deletions: [(typeof SEALED_STORES)[number], string][],
  ) {
    const keys: [string, string][] = [];
    for (const [s, id] of deletions)
      keys.push([s, await this.table(s).rowKey(id)]);
    if (!keys.length) return;
    const tx = this.db.transaction(
      [...new Set(keys.map(([s]) => s))],
      "readwrite",
    );
    for (const [s, key] of keys) await tx.objectStore(s).delete(key);
    await tx.done;
  }

  deleteThread(id: string) {
    return this.change(async () => {
      const messages = await this.messages(id);
      await this.deleteRows([
        ...messages.map((m): ["messages", string] => ["messages", m.id]),
        ["threads", id],
      ]);
    });
  }

  /** Conversations only; usage, grants and audit stay. */
  deleteTranscripts(compartment: string) {
    return this.change(async () => {
      const tx = this.db.transaction(["threads", "messages"], "readwrite");
      for (const name of ["threads", "messages"] as const) {
        const store = tx.objectStore(name);
        for (const key of await store
          .index("byCompartment")
          .getAllKeys(compartment))
          await store.delete(key);
      }
      await tx.done;
    });
  }

  /**
   * Applies "keep for N days": older messages go, and so does a conversation
   * once nothing in it is left.
   */
  prune(at = Date.now()) {
    return this.change(async () => {
      const timed = (await this.compartments()).filter(
        (c) => c.retention.kind === "days",
      );
      const deletions: [(typeof SEALED_STORES)[number], string][] = [];
      for (const c of timed) {
        if (c.retention.kind !== "days") continue;
        const cutoff = new Date(
          at - c.retention.days * 86_400_000,
        ).toISOString();
        const kept = new Set<string>();
        for (const m of await this.messagesT.inCompartment(c.id)) {
          if (m.at < cutoff) deletions.push(["messages", m.id]);
          else kept.add(m.threadId);
        }
        for (const t of await this.threadsT.inCompartment(c.id)) {
          if (!kept.has(t.id) && t.updatedAt < cutoff)
            deletions.push(["threads", t.id]);
        }
      }
      await this.deleteRows(deletions);
    });
  }

  // ---- Events ---------------------------------------------------------------

  /** In the order they happened (ids sort by time). */
  async events(compartment?: string) {
    return (
      compartment
        ? await this.eventsT.inCompartment(compartment)
        : await this.eventsT.all()
    ).sort(byId);
  }
  putEvent(e: InteractionEvent) {
    return this.change(() => this.eventsT.put(e));
  }
  deleteEvent(id: string) {
    return this.change(() => this.eventsT.delete(id));
  }

  async snapshot(): Promise<InteractionLog> {
    const [compartments, threads, messages, events] = await Promise.all([
      this.compartmentsT.all(),
      this.threadsT.all(),
      this.messagesT.all(),
      this.eventsT.all(),
    ]);
    return {
      compartments: compartments.sort(byId),
      threads: threads.sort(byId),
      messages: messages.sort(byId),
      events: events.sort(byId),
    };
  }
}

function nameFromOrigin(appId: string) {
  try {
    return new URL(appId).hostname;
  } catch {
    return appId;
  }
}
