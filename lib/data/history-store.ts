// The Interaction Log on this device (Phase 1). Everything is filed under a
// compartment: one per install, plus one for the BlankFrame assistant
// (decision 1.2). Removing an app's history removes its compartment and
// everything in it, audit included (decision 1.3).

import { openDB, type DBSchema, type IDBPDatabase } from "idb";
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

interface HistoryDB extends DBSchema {
  compartments: { key: string; value: Compartment; indexes: { byApp: string } };
  threads: {
    key: string;
    value: ThreadRecord;
    indexes: { byCompartment: string };
  };
  messages: {
    key: string;
    value: MessageRecord;
    indexes: { byThread: string; byCompartment: string };
  };
  events: {
    key: string;
    value: InteractionEvent;
    indexes: { byCompartment: string };
  };
}

const LOG_STORES = ["threads", "messages", "events"] as const;

const now = () => new Date().toISOString();

export class HistoryStore {
  private constructor(private db: IDBPDatabase<HistoryDB>) {}

  static async open(name: string): Promise<HistoryStore> {
    const db = await openDB<HistoryDB>(name, 1, {
      upgrade(db) {
        db.createObjectStore("compartments", { keyPath: "id" }).createIndex(
          "byApp",
          "appId",
        );
        db.createObjectStore("threads", { keyPath: "id" }).createIndex(
          "byCompartment",
          "compartment",
        );
        const messages = db.createObjectStore("messages", { keyPath: "id" });
        messages.createIndex("byThread", "threadId");
        messages.createIndex("byCompartment", "compartment");
        db.createObjectStore("events", { keyPath: "id" }).createIndex(
          "byCompartment",
          "compartment",
        );
      },
    });
    return new HistoryStore(db);
  }

  close() {
    this.db.close();
  }

  // ---- Compartments ---------------------------------------------------------

  compartments() {
    return this.db.getAll("compartments");
  }
  compartment(id: string) {
    return this.db.get("compartments", id);
  }

  /** The compartment for the app as installed now. Removed installs don't count. */
  async activeFor(appId: string): Promise<Compartment | undefined> {
    if (appId === ASSISTANT.appId)
      return this.compartment(ASSISTANT.compartment);
    const all = await this.db.getAllFromIndex("compartments", "byApp", appId);
    return all
      .filter((c) => !c.removedAt)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .at(-1);
  }

  /**
   * The active compartment for an app, created if there isn't one yet. Looking
   * and creating happen in one transaction, so two callers at once (two tabs,
   * or React running start-up twice in development) get the same compartment.
   */
  async ensure(appId: string): Promise<Compartment> {
    const tx = this.db.transaction("compartments", "readwrite");
    const assistant = appId === ASSISTANT.appId;
    const existing = assistant
      ? await tx.store.get(ASSISTANT.compartment)
      : (await tx.store.index("byApp").getAll(appId))
          .filter((c) => !c.removedAt)
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
          .at(-1);
    if (existing) {
      await tx.done;
      return existing;
    }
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
    await tx.store.put(c);
    await tx.done;
    return c;
  }

  /**
   * Repairs a log where one app ended up with more than one active compartment
   * (possible before `ensure` was a single transaction). The oldest is kept;
   * everything in the others moves into it.
   */
  async mergeDuplicates() {
    const tx = this.db.transaction(
      ["compartments", ...LOG_STORES],
      "readwrite",
    );
    const byApp = new Map<string, Compartment[]>();
    for (const c of await tx.objectStore("compartments").getAll()) {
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
      await tx.objectStore("compartments").put({
        ...keep,
        install: latest.install ?? keep.install,
        retention: latest.retention,
        name: latest.name,
        rev: keep.rev + 1,
        updatedAt: now(),
      });
      for (const dup of group.slice(1)) {
        for (const name of LOG_STORES) {
          const store = tx.objectStore(name);
          for (const r of await store.index("byCompartment").getAll(dup.id)) {
            const moved: Record<string, unknown> = {
              ...r,
              compartment: keep.id,
            };
            if (moved.kind === "grant") {
              // Grant ids name their compartment. The newer grant wins.
              await store.delete(r.id);
              moved.id = `grant:${keep.id}:${String(moved.scope)}`;
              const held = (await store.get(String(moved.id))) as
                | { grantedAt?: string }
                | undefined;
              if (held && (held.grantedAt ?? "") >= String(moved.grantedAt))
                continue;
            }
            await store.put(moved as never);
          }
        }
        await tx.objectStore("compartments").delete(dup.id);
      }
    }
    await tx.done;
  }

  async putCompartment(c: Compartment) {
    await this.db.put("compartments", c);
  }

  async setRetention(id: string, retention: Retention) {
    const c = await this.compartment(id);
    if (!c) return;
    await this.putCompartment({
      ...c,
      retention,
      rev: c.rev + 1,
      updatedAt: now(),
    });
    if (retention.kind === "off") await this.deleteTranscripts(id);
    else await this.prune();
  }

  /** The whole compartment goes: conversations, usage, grants and audit. */
  async removeCompartment(id: string) {
    const tx = this.db.transaction(
      ["compartments", ...LOG_STORES],
      "readwrite",
    );
    for (const name of LOG_STORES) {
      const store = tx.objectStore(name);
      for (const key of await store.index("byCompartment").getAllKeys(id)) {
        await store.delete(key);
      }
    }
    await tx.objectStore("compartments").delete(id);
    await tx.done;
  }

  // ---- Threads and messages -------------------------------------------------

  thread(id: string) {
    return this.db.get("threads", id);
  }
  threads(compartment: string) {
    return this.db.getAllFromIndex("threads", "byCompartment", compartment);
  }
  async putThread(t: ThreadRecord) {
    await this.db.put("threads", t);
  }

  /** In the order they were written (ids sort by time). */
  messages(threadId: string) {
    return this.db.getAllFromIndex("messages", "byThread", threadId);
  }
  compartmentMessages(compartment: string) {
    return this.db.getAllFromIndex("messages", "byCompartment", compartment);
  }
  async addMessage(m: MessageRecord) {
    await this.db.put("messages", m);
  }

  async deleteThread(id: string) {
    const tx = this.db.transaction(["threads", "messages"], "readwrite");
    const messages = tx.objectStore("messages");
    for (const key of await messages.index("byThread").getAllKeys(id)) {
      await messages.delete(key);
    }
    await tx.objectStore("threads").delete(id);
    await tx.done;
  }

  /** Conversations only; usage, grants and audit stay. */
  async deleteTranscripts(compartment: string) {
    const tx = this.db.transaction(["threads", "messages"], "readwrite");
    for (const name of ["threads", "messages"] as const) {
      const store = tx.objectStore(name);
      for (const key of await store
        .index("byCompartment")
        .getAllKeys(compartment)) {
        await store.delete(key);
      }
    }
    await tx.done;
  }

  /**
   * Applies "keep for N days": older messages go, and so does a conversation
   * once nothing in it is left.
   */
  async prune(at = Date.now()) {
    const timed = (await this.compartments()).filter(
      (c) => c.retention.kind === "days",
    );
    for (const c of timed) {
      if (c.retention.kind !== "days") continue;
      const cutoff = new Date(at - c.retention.days * 86_400_000).toISOString();
      const tx = this.db.transaction(["threads", "messages"], "readwrite");
      const messages = tx.objectStore("messages");
      const kept = new Set<string>();
      for (const m of await messages.index("byCompartment").getAll(c.id)) {
        if (m.at < cutoff) await messages.delete(m.id);
        else kept.add(m.threadId);
      }
      const threads = tx.objectStore("threads");
      for (const t of await threads.index("byCompartment").getAll(c.id)) {
        if (!kept.has(t.id) && t.updatedAt < cutoff) await threads.delete(t.id);
      }
      await tx.done;
    }
  }

  // ---- Events ---------------------------------------------------------------

  /** In the order they happened (ids sort by time). */
  events(compartment?: string) {
    return compartment
      ? this.db.getAllFromIndex("events", "byCompartment", compartment)
      : this.db.getAll("events");
  }
  async putEvent(e: InteractionEvent) {
    await this.db.put("events", e);
  }
  async deleteEvent(id: string) {
    await this.db.delete("events", id);
  }

  async snapshot(): Promise<InteractionLog> {
    const tx = this.db.transaction(["compartments", ...LOG_STORES], "readonly");
    const [compartments, threads, messages, events] = await Promise.all([
      tx.objectStore("compartments").getAll(),
      tx.objectStore("threads").getAll(),
      tx.objectStore("messages").getAll(),
      tx.objectStore("events").getAll(),
    ]);
    await tx.done;
    return { compartments, threads, messages, events };
  }
}

function nameFromOrigin(appId: string) {
  try {
    return new URL(appId).hostname;
  } catch {
    return appId;
  }
}
