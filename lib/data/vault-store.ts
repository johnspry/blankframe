// The Profile Vault on this device: one IndexedDB database of sealed envelope
// records (Phases 1 and 3). Each record is encrypted on its own with the
// Vault Key; a row shows only a hash of the id and the revision. Bodies are
// opaque here; kinds and schemas this version doesn't know are stored and
// returned unchanged.
//
// Reads open rows as they're asked for, so every tab sees the same data.
// Changes run one at a time under a lock shared with other tabs, because a
// transaction can't stay open across encryption (lib/crypto/exclusive.ts).

import { openDB, type IDBPDatabase } from "idb";
import { exclusive } from "@/lib/crypto/exclusive";
import type { KeyRing } from "@/lib/crypto/keys";
import type { SealedRow } from "@/lib/crypto/seal";
import { SealedTable } from "@/lib/crypto/table";
import { bump, tombstone, type RecordEdit } from "./ops";
import type { VaultRecord } from "./records";

/** v1 (Phase 1) held plain records; v2 holds sealed rows. */
const VERSION = 2;

export class VaultStore {
  private records: SealedTable<VaultRecord>;

  private constructor(
    private db: IDBPDatabase,
    private name: string,
    keys: KeyRing,
  ) {
    this.records = new SealedTable<VaultRecord>(db, {
      domain: "vault",
      store: "records",
      idKey: () => keys.vaultIdKey,
      sealKey: async () => keys.vaultKey,
      compartmentOf: () => undefined,
      revOf: (r) => r.rev,
    });
  }

  static async open(name: string, keys: KeyRing): Promise<VaultStore> {
    const db = await openDB(name, VERSION, {
      upgrade(db, from, _to, tx) {
        // Phase 1's plain records wait in "plain" until they're sealed.
        if (from === 1) tx.objectStore("records").name = "plain";
        db.createObjectStore("records", { keyPath: "key" });
      },
    });
    const store = new VaultStore(db, name, keys);
    await store.sealPlain();
    return store;
  }

  close() {
    this.db.close();
  }

  private change<T>(fn: () => Promise<T>) {
    return exclusive(`${this.name}:write`, fn);
  }

  /** Seals what Phase 1 stored in plain form, then empties the plain store. */
  private async sealPlain() {
    if (!this.db.objectStoreNames.contains("plain")) return;
    await this.change(async () => {
      const plain = (await this.db.getAll("plain")) as VaultRecord[];
      if (!plain.length) return;
      const rows: SealedRow[] = [];
      for (const r of plain) rows.push(await this.records.seal(r));
      const tx = this.db.transaction(["records", "plain"], "readwrite");
      for (const row of rows) await tx.objectStore("records").put(row);
      await tx.objectStore("plain").clear();
      await tx.done;
    });
  }

  /** Every record, tombstones included. */
  all() {
    return this.records.all();
  }
  async list(kind: string) {
    return (await this.records.all()).filter((r) => r.kind === kind);
  }
  get(id: string) {
    return this.records.get(id);
  }

  /**
   * Writes a whole record. Callers bump `rev` themselves, or use `update`.
   * Never over a tombstone: once deleted, an id stays deleted, whatever a
   * stale copy, a re-run seed or an import says. Returns whether it wrote.
   */
  put(record: VaultRecord): Promise<boolean> {
    return this.change(async () => {
      const current = await this.records.get(record.id);
      const write = !current?.deleted || Boolean(record.deleted);
      if (write) await this.records.put(record);
      return write;
    });
  }

  /**
   * For imports: writes the record only if this device has nothing newer.
   * A new id is written; an existing one only if the record's revision is
   * higher, so an edit made while the import screen was open isn't lost.
   * Never over a tombstone.
   */
  putIfNewer(record: VaultRecord): Promise<boolean> {
    return this.change(async () => {
      const current = await this.records.get(record.id);
      const write = !current || (!current.deleted && current.rev < record.rev);
      if (write) await this.records.put(record);
      return write;
    });
  }

  /** Reads, edits and writes back as one change, with a new revision. */
  update(id: string, edit: RecordEdit): Promise<VaultRecord | undefined> {
    return this.change(async () => {
      const current = await this.records.get(id);
      if (!current) return undefined;
      const next = bump(current, edit);
      if (next !== current) await this.records.put(next);
      return next;
    });
  }

  /** Leaves a tombstone. Nothing is ever hard-deleted from the vault. */
  remove(id: string, reason?: Parameters<typeof tombstone>[1]) {
    return this.change(async () => {
      const current = await this.records.get(id);
      if (current && !current.deleted)
        await this.records.put(tombstone(current, reason));
    });
  }
}
