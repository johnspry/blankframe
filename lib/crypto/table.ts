// One IndexedDB object store of sealed rows. Rows are keyed by a hash of the
// record's id; the real id is inside, and opening checks that it hashes back
// to the row's key, so a row can't be moved to another id. The only index is
// by compartment, which decision 3.3 leaves readable. Any other lookup (by
// kind, by app, by thread) is done on the opened records, in memory.

import type { IDBPDatabase } from "idb";
import { LockedError } from "./keys";
import { SealError, blindId, open, seal, type SealedRow } from "./seal";

export interface TableOptions<T> {
  domain: "vault" | "history";
  store: string;
  /** The key that hashes ids into row keys. */
  idKey: () => CryptoKey;
  /** The key that seals a record of this compartment (none in the vault). */
  sealKey: (compartment: string | undefined) => Promise<CryptoKey>;
  compartmentOf: (value: T) => string | undefined;
  /** Records without a revision (events) count as revision 0. */
  revOf?: (value: T) => number;
}

export class SealedTable<T extends { id: string }> {
  constructor(
    // The tables share one database whose schema differs per store.
    private db: IDBPDatabase<any>, // eslint-disable-line @typescript-eslint/no-explicit-any
    private o: TableOptions<T>,
  ) {}

  get store() {
    return this.o.store;
  }

  rowKey(id: string) {
    return blindId(this.o.idKey(), this.o.store, id);
  }

  private ctx(rowKey: string, compartment: string | undefined) {
    return {
      domain: this.o.domain,
      store: this.o.store,
      id: rowKey,
      compartment,
    };
  }

  async seal(value: T): Promise<SealedRow> {
    const key = await this.rowKey(value.id);
    const compartment = this.o.compartmentOf(value);
    const rev = this.o.revOf?.(value) ?? 0;
    return seal(
      await this.o.sealKey(compartment),
      { ...this.ctx(key, compartment), rev },
      value,
      key,
    );
  }

  /** Opens a row; throws SealError if it isn't what it claims to be. */
  async open(row: SealedRow): Promise<T> {
    const value = await open<T>(
      await this.o.sealKey(row.compartment),
      this.ctx(row.key, row.compartment),
      row,
    );
    if (
      typeof value?.id !== "string" ||
      (await this.rowKey(value.id)) !== row.key ||
      this.o.compartmentOf(value) !== row.compartment
    )
      throw new SealError();
    return value;
  }

  /** Opens every row it can. Rows that don't open (a removed app's key is gone) are skipped. */
  async openAll(rows: SealedRow[]): Promise<T[]> {
    const out: T[] = [];
    for (const row of rows) {
      try {
        out.push(await this.open(row));
      } catch (e) {
        if (e instanceof LockedError) throw e;
        if (!(e instanceof SealError)) throw e;
      }
    }
    return out;
  }

  async row(id: string): Promise<SealedRow | undefined> {
    return this.db.get(this.o.store, await this.rowKey(id));
  }

  async get(id: string): Promise<T | undefined> {
    const row = await this.row(id);
    if (!row) return undefined;
    try {
      return await this.open(row);
    } catch (e) {
      if (e instanceof SealError) return undefined;
      throw e;
    }
  }

  async all(): Promise<T[]> {
    return this.openAll(await this.db.getAll(this.o.store));
  }

  async inCompartment(compartment: string): Promise<T[]> {
    return this.openAll(
      await this.db.getAllFromIndex(this.o.store, "byCompartment", compartment),
    );
  }

  async put(value: T) {
    await this.db.put(this.o.store, await this.seal(value));
  }

  async delete(id: string) {
    await this.db.delete(this.o.store, await this.rowKey(id));
  }
}
