// The Profile Vault on this device (Phase 1): one IndexedDB database with one
// store of envelope records. Bodies are opaque here; kinds and schemas this
// version doesn't know are stored and returned unchanged.

import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import { bump, tombstone, type RecordEdit } from "./ops";
import type { VaultRecord } from "./records";

interface VaultDB extends DBSchema {
  records: { key: string; value: VaultRecord; indexes: { byKind: string } };
}

export class VaultStore {
  private constructor(private db: IDBPDatabase<VaultDB>) {}

  static async open(name: string): Promise<VaultStore> {
    const db = await openDB<VaultDB>(name, 1, {
      upgrade(db) {
        const records = db.createObjectStore("records", { keyPath: "id" });
        records.createIndex("byKind", "kind");
      },
    });
    return new VaultStore(db);
  }

  close() {
    this.db.close();
  }

  /** Every record, tombstones included. */
  all() {
    return this.db.getAll("records");
  }
  list(kind: string) {
    return this.db.getAllFromIndex("records", "byKind", kind);
  }
  get(id: string) {
    return this.db.get("records", id);
  }

  /**
   * Writes a whole record. Callers bump `rev` themselves, or use `update`.
   * Never over a tombstone: once deleted, an id stays deleted, whatever a
   * stale copy, a re-run seed or an import says. Returns whether it wrote.
   */
  async put(record: VaultRecord): Promise<boolean> {
    const tx = this.db.transaction("records", "readwrite");
    const current = await tx.store.get(record.id);
    const write = !current?.deleted || Boolean(record.deleted);
    if (write) await tx.store.put(record);
    await tx.done;
    return write;
  }

  /**
   * For imports: writes the record only if this device has nothing newer.
   * A new id is written; an existing one only if the record's revision is
   * higher, so an edit made while the import screen was open isn't lost.
   * Never over a tombstone.
   */
  async putIfNewer(record: VaultRecord): Promise<boolean> {
    const tx = this.db.transaction("records", "readwrite");
    const current = await tx.store.get(record.id);
    const write = !current || (!current.deleted && current.rev < record.rev);
    if (write) await tx.store.put(record);
    await tx.done;
    return write;
  }

  /** Reads, edits and writes back in one transaction, with a new revision. */
  async update(id: string, edit: RecordEdit): Promise<VaultRecord | undefined> {
    const tx = this.db.transaction("records", "readwrite");
    const current = await tx.store.get(id);
    if (!current) {
      await tx.done;
      return undefined;
    }
    const next = bump(current, edit);
    if (next !== current) await tx.store.put(next);
    await tx.done;
    return next;
  }

  /** Leaves a tombstone. Nothing is ever hard-deleted from the vault. */
  async remove(id: string, reason?: Parameters<typeof tombstone>[1]) {
    const tx = this.db.transaction("records", "readwrite");
    const current = await tx.store.get(id);
    if (current && !current.deleted)
      await tx.store.put(tombstone(current, reason));
    await tx.done;
  }
}
