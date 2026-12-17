// Phase 3: encryption on the device (docs/data-architecture.md, decisions 3.1–3.3).
import { describe, expect, it } from "vitest";
import { openDB } from "idb";
import { HostStore } from "@/lib/host/store";
import { LockedError, MockUnlock } from "@/lib/crypto/keys";
import {
  SealError,
  blindId,
  open,
  pad,
  paddedSize,
  seal,
  unpad,
  type SealedRow,
} from "@/lib/crypto/seal";
import { installed } from "./helpers";

let n = 0;
const name = () => `p3-${Date.now()}-${n++}`;
const aes = () =>
  crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);

/** Everything stored in one database, row by row, exactly as it's on disk. */
async function rawRows(db: string) {
  const raw = await openDB(db);
  const out: Record<string, unknown[]> = {};
  for (const s of raw.objectStoreNames) out[s] = await raw.getAll(s);
  raw.close();
  return out;
}

/** Every readable string and number in a row, at any depth. ArrayBuffers aren't readable. */
function readable(v: unknown): string[] {
  if (typeof v === "string") return [v];
  if (typeof v === "number") return [String(v)];
  if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) return [];
  if (v && typeof v === "object") return Object.values(v).flatMap(readable);
  return [];
}

async function storeWithData(db: string) {
  const store = await HostStore.open(db);
  await store.setProfile({ name: "Sam Example", email: "sam@example.com" });
  await store.putMemory({
    id: "mem_health_1",
    topic: "health",
    text: "Has a sore knee.",
    source: "user-stated",
    updatedAt: new Date().toISOString(),
    shareable: false,
    confirmed: true,
  });
  const app = installed();
  await store.putApp(app);
  await store.addMessage({
    threadId: "thr_kyoto",
    appId: app.id,
    role: "user",
    text: "Kyoto in April",
    at: new Date().toISOString(),
  });
  await store.putGrant({
    appId: app.id,
    scope: "context.memory.read:music",
    grantedAt: new Date().toISOString(),
    duration: "until-revoked",
    grantedVia: "install",
  });
  return { store, app };
}

describe("sealing one record", () => {
  const ctx = {
    domain: "history" as const,
    store: "messages",
    id: "row1",
    compartment: "cmp_a",
  };

  it("pads to size buckets, so lengths don't show", () => {
    expect(paddedSize(10)).toBe(256);
    expect(paddedSize(300)).toBe(1024);
    expect(paddedSize(5000)).toBe(16384);
    expect(paddedSize(20000)).toBe(32768);
    const data = new TextEncoder().encode("hello");
    expect(pad(data)).toHaveLength(256);
    expect(new TextDecoder().decode(unpad(pad(data)))).toBe("hello");
  });

  it("opens only where it was sealed: no swapping, moving or rolling back", async () => {
    const key = await aes();
    const row = await seal(key, { ...ctx, rev: 2 }, { text: "hi" }, "row1");
    expect(await open(key, ctx, row)).toEqual({ text: "hi" });

    const fails = (r: SealedRow, c = ctx, k = key) =>
      expect(open(k, c, r)).rejects.toThrow(SealError);
    await fails({ ...row, rev: 1 });
    await fails(row, { ...ctx, compartment: "cmp_b" });
    await fails(
      { ...row, compartment: "cmp_b" },
      { ...ctx, compartment: "cmp_b" },
    );
    await fails(row, { ...ctx, store: "threads" });
    await fails(row, { ...ctx, id: "row2" });
    await fails(row, ctx, await aes());
    const ct = new Uint8Array(row.ct.slice(0));
    ct[0] ^= 1;
    await fails({ ...row, ct: ct.buffer });
  });
});

describe("Phase 3: done when", () => {
  it("stores nothing readable: no content, no app names, no telling ids", async () => {
    const db = name();
    const { store, app } = await storeWithData(db);
    store.close();

    const secrets = [
      "Sam Example",
      "sam@example.com",
      "sore knee",
      "Kyoto",
      "health",
      "mem_health_1",
      "music",
      app.id,
      "thr_kyoto",
    ];
    for (const part of ["vault", "history"]) {
      const rows = await rawRows(`${db}-${part}`);
      expect(Object.values(rows).flat().length).toBeGreaterThan(0);
      const text = Object.values(rows).flat().flatMap(readable).join("\n");
      for (const s of secrets) expect(text).not.toContain(s);
      for (const row of Object.values(rows).flat() as Record<string, unknown>[])
        if ("ct" in row)
          expect(Object.keys(row).sort()).toEqual(
            [
              "ct",
              "iv",
              "key",
              "rev",
              "v",
              ...("compartment" in row ? ["compartment"] : []),
            ].sort(),
          );
    }
  });

  it("can't be read while locked, or with an unlock method that isn't set up", async () => {
    const db = name();
    const { store } = await storeWithData(db);
    expect(store.locked).toBe(false);
    store.lock();
    expect(store.locked).toBe(true);
    await expect(store.vault.all()).rejects.toThrow(LockedError);
    await expect(store.listApps()).rejects.toThrow(LockedError);
    await expect(store.unlock(new MockUnlock())).rejects.toThrow(
      /isn't set up/,
    );
    store.close();

    await expect(
      HostStore.open(db, { unlock: () => new MockUnlock() }),
    ).rejects.toThrow(LockedError);

    // The device key still unlocks it.
    const again = await HostStore.open(db);
    expect((await again.getProfile()).name).toBe("Sam Example");
    again.close();
  });

  it("a test unlock method works the same way, and locks again", async () => {
    const db = name();
    const method = new MockUnlock();
    const store = await HostStore.open(db, { unlock: () => method });
    await store.setProfile({ name: "Robin" });
    store.lock();
    await expect(store.getProfile()).rejects.toThrow(LockedError);
    await store.unlock(method);
    expect((await store.getProfile()).name).toBe("Robin");
    store.close();
  });

  it("removing an app makes its records undecryptable, even if their bytes remain", async () => {
    const db = name();
    const { store, app } = await storeWithData(db);
    const c = (await store.history.activeFor(app.id))!;
    const before = await rawRows(`${db}-history`);
    expect(
      before.keys.some(
        (k) => (k as { compartment: string }).compartment === c.id,
      ),
    ).toBe(true);

    await store.removeApp(app.id, true);
    const after = await rawRows(`${db}-history`);
    expect(
      after.keys.some(
        (k) => (k as { compartment: string }).compartment === c.id,
      ),
    ).toBe(false);

    // Put the removed app's rows back, as if they'd lingered on disk.
    const raw = await openDB(`${db}-history`);
    for (const s of ["compartments", "messages", "events"])
      for (const row of before[s] as SealedRow[])
        if (row.compartment === c.id) await raw.put(s, row);
    raw.close();

    expect(await store.listApps()).toEqual([]);
    expect((await store.snapshot()).log.messages).toEqual([]);
    expect(await store.history.compartmentMessages(c.id)).toEqual([]);
    store.close();

    // A fresh start doesn't bring them back either.
    const again = await HostStore.open(db);
    expect(
      (await again.snapshot()).log.compartments.map((x) => x.id),
    ).not.toContain(c.id);
    again.close();
  });
});

describe("row keys", () => {
  it("are a keyed hash of the id, different per store and per key", async () => {
    const k1 = await crypto.subtle.generateKey(
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const k2 = await crypto.subtle.generateKey(
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const a = await blindId(k1, "records", "mem_health_1");
    expect(a).toMatch(/^[\w-]{22}$/);
    expect(a).toBe(await blindId(k1, "records", "mem_health_1"));
    expect(a).not.toBe(await blindId(k1, "threads", "mem_health_1"));
    expect(a).not.toBe(await blindId(k2, "records", "mem_health_1"));
  });
});

describe("migration from Phase 1's plain databases", () => {
  it("seals plain records in place and empties the plain stores", async () => {
    const db = name();
    const at = "2026-12-01T00:00:00.000Z";
    const vault = await openDB(`${db}-vault`, 1, {
      upgrade(d) {
        d.createObjectStore("records", { keyPath: "id" }).createIndex(
          "byKind",
          "kind",
        );
      },
    });
    await vault.put("records", {
      id: "rec_mem_1",
      rev: 3,
      createdAt: at,
      updatedAt: at,
      kind: "memory",
      schema: "bf.memory.note/0",
      mediaType: "application/json",
      body: { text: "Prefers window seats." },
      policy: {
        shareable: true,
        confirmed: true,
        sensitivity: "normal",
        labels: ["travel"],
      },
      provenance: { claim: "asserted", by: "user", at },
    });
    vault.close();

    const history = await openDB(`${db}-history`, 1, {
      upgrade(d) {
        d.createObjectStore("compartments", { keyPath: "id" }).createIndex(
          "byApp",
          "appId",
        );
        d.createObjectStore("threads", { keyPath: "id" }).createIndex(
          "byCompartment",
          "compartment",
        );
        const m = d.createObjectStore("messages", { keyPath: "id" });
        m.createIndex("byThread", "threadId");
        m.createIndex("byCompartment", "compartment");
        d.createObjectStore("events", { keyPath: "id" }).createIndex(
          "byCompartment",
          "compartment",
        );
      },
    });
    await history.put("compartments", {
      id: "cmp_old",
      rev: 1,
      createdAt: at,
      updatedAt: at,
      appId: "https://app.example",
      name: "Example",
      installedAt: at,
      retention: { kind: "forever" },
      install: installedInfo(),
    });
    await history.put("messages", {
      id: "msg_1",
      rev: 1,
      createdAt: at,
      updatedAt: at,
      compartment: "cmp_old",
      threadId: "thr_1",
      role: "user",
      text: "Plain once",
      at,
    });
    history.close();

    const store = await HostStore.open(db);
    expect((await store.vault.get("rec_mem_1"))?.rev).toBe(3);
    expect((await store.listApps()).map((a) => a.id)).toEqual([
      "https://app.example",
    ]);
    expect((await store.history.messages("thr_1")).map((m) => m.text)).toEqual([
      "Plain once",
    ]);
    store.close();

    const v = await rawRows(`${db}-vault`);
    const h = await rawRows(`${db}-history`);
    expect(v.plain).toEqual([]);
    expect(h.plain_messages).toEqual([]);
    expect(h.plain_compartments).toEqual([]);
    expect(JSON.stringify(readable(h))).not.toContain("Plain once");
  });
});

function installedInfo() {
  const app = installed();
  return {
    descriptor: app.descriptor,
    analysisEnabled: false,
    signature: { status: "unsigned" },
    installSubject: "sub-1",
  };
}
