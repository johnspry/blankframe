// Phase 1 storage: the vault and the Interaction Log behind HostStore, and
// the move from the single v1 database.
import { describe, expect, it } from "vitest";
import { openDB } from "idb";
import { HostStore } from "@/lib/host/store";
import { resolveSource, withSensitive } from "@/lib/data/ops";
import { createRecord } from "@/lib/data/ops";
import { installed, openStore } from "./helpers";

let n = 0;
const name = () => `p1-${Date.now()}-${n++}`;

/** A database as v1 of BlankFrame left it. */
async function seedV1(db: string) {
  const v1 = await openDB(db, 1, {
    upgrade(d) {
      d.createObjectStore("apps", { keyPath: "id" });
      d.createObjectStore("grants", {
        keyPath: ["appId", "scope"],
      }).createIndex("byApp", "appId");
      d.createObjectStore("audit", {
        keyPath: "id",
        autoIncrement: true,
      }).createIndex("byApp", "appId");
      d.createObjectStore("threads", { keyPath: "id" }).createIndex(
        "byApp",
        "appId",
      );
      const m = d.createObjectStore("messages", {
        keyPath: "id",
        autoIncrement: true,
      });
      m.createIndex("byThread", "threadId");
      m.createIndex("byApp", "appId");
      d.createObjectStore("memory", { keyPath: "id" });
      d.createObjectStore("preferences", { keyPath: "id" });
      d.createObjectStore("usage", {
        keyPath: "id",
        autoIncrement: true,
      }).createIndex("byApp", "appId");
      d.createObjectStore("assistant", { keyPath: "id", autoIncrement: true });
      d.createObjectStore("kv");
    },
  });
  const app = installed();
  const at = "2026-11-01T10:00:00.000Z";
  await v1.put("apps", app);
  await v1.put("grants", {
    appId: app.id,
    scope: "profile",
    grantedAt: at,
    duration: "until-revoked",
    grantedVia: "install",
  });
  for (const kind of ["install", "grant", "context-delivery"])
    await v1.add("audit", { at, appId: app.id, kind });
  await v1.add("audit", { at, appId: "https://gone.example", kind: "remove" });
  await v1.put("threads", {
    id: "t1",
    appId: app.id,
    title: "Hello",
    createdAt: at,
    updatedAt: at,
    lastState: { bpm: 120 },
  });
  for (const text of ["one", "two", "three"])
    await v1.add("messages", {
      threadId: "t1",
      appId: app.id,
      role: "user",
      text,
      at,
    });
  await v1.put("memory", {
    id: "m1",
    topic: "music",
    text: "Likes house.",
    source: "user-stated",
    updatedAt: at,
    shareable: true,
    confirmed: true,
  });
  await v1.put("preferences", {
    id: "p1",
    group: "units",
    text: "Uses kilometres.",
    source: "user-stated",
    updatedAt: at,
    shareable: true,
  });
  await v1.add("usage", { appId: app.id, start: 1000, end: 61_000 });
  await v1.add("assistant", { role: "user", text: "hi agent", at });
  await v1.put("kv", { name: "Sam", timeZone: "Europe/London" }, "profile");
  await v1.put("kv", { accent: "green" }, "settings");
  v1.close();
  return app;
}

describe("migration from v1", () => {
  it("moves everything into the vault and the log, once", async () => {
    const db = name();
    const app = await seedV1(db);
    const store = await HostStore.open(db);

    expect((await store.listApps()).map((a) => a.id)).toEqual([app.id]);
    expect(await store.getProfile()).toEqual({
      name: "Sam",
      timeZone: "Europe/London",
    });
    expect((await store.getSettings()).accent).toBe("green");
    expect((await store.listMemory()).map((m) => m.text)).toEqual([
      "Likes house.",
    ]);
    expect((await store.listPreferences()).map((p) => p.text)).toEqual([
      "Uses kilometres.",
    ]);
    expect((await store.listGrants(app.id)).map((g) => g.scope)).toEqual([
      "profile",
    ]);
    expect((await store.listAudit(app.id)).map((a) => a.kind)).toEqual([
      "install",
      "grant",
      "context-delivery",
    ]);
    expect((await store.listMessages("t1")).map((m) => m.text)).toEqual([
      "one",
      "two",
      "three",
    ]);
    expect((await store.getThread("t1"))?.lastState).toEqual({ bpm: 120 });
    expect(await store.listUsage(app.id)).toMatchObject([
      { start: 1000, end: 61_000 },
    ]);
    expect((await store.listAssistantMessages()).map((m) => m.text)).toEqual([
      "hi agent",
    ]);

    const snap = await store.snapshot();
    const gone = snap.log.compartments.find(
      (c) => c.appId === "https://gone.example",
    );
    expect(gone?.removedAt).toBeDefined();
    expect(snap.vault.records.find((r) => r.kind === "profile")?.body).toEqual({
      name: "Sam",
      zoneinfo: "Europe/London",
    });
    store.close();

    // The old stores are empty and a second open copies nothing again.
    const raw = await openDB(db);
    expect(await raw.count("messages")).toBe(0);
    expect(await raw.get("kv", "profile")).toBeUndefined();
    raw.close();
    const again = await HostStore.open(db);
    expect((await again.listMessages("t1")).length).toBe(3);
    expect((await again.listAudit()).length).toBe(4);
    again.close();
  });

  it("starts a fresh device with only the small key/value store and its keys", async () => {
    const db = name();
    const store = await HostStore.open(db);
    store.close();
    const raw = await openDB(db);
    expect([...raw.objectStoreNames]).toEqual(["keys", "kv"]);
    raw.close();
  });
});

describe("compartments", () => {
  it("removing with history deleted takes the whole compartment, audit too", async () => {
    const store = await openStore();
    const app = installed();
    await store.putApp(app);
    await store.appendAudit({ appId: app.id, kind: "install" });
    await store.addMessage({
      threadId: "t",
      appId: app.id,
      role: "user",
      text: "hi",
      at: new Date().toISOString(),
    });
    const cmp = (await store.history.activeFor(app.id))!.id;
    await store.addSuggestedMemory({
      id: "s1",
      topic: "food",
      text: "Likes ramen.",
      by: "assistant:mock",
      appId: app.id,
    });

    await store.removeApp(app.id, true);
    const snap = await store.snapshot();
    expect(snap.log.compartments).toEqual([]);
    expect(snap.log.events).toEqual([]);
    expect(snap.log.messages).toEqual([]);
    // The memory stays; its source now reads as deleted.
    const mem = snap.vault.records.find((r) => r.id === "s1")!;
    expect(mem.provenance.sources).toEqual([{ compartment: cmp }]);
    expect(resolveSource(snap, mem.provenance.sources![0])).toEqual({
      status: "deleted",
    });
  });

  it("keeping history files it under the old install; a reinstall starts empty", async () => {
    const store = await openStore();
    const app = installed();
    await store.putApp(app);
    await store.putGrant({
      appId: app.id,
      scope: "profile",
      grantedAt: "",
      duration: "until-revoked",
      grantedVia: "install",
    });
    await store.putThread({
      id: "t",
      appId: app.id,
      title: "Old",
      createdAt: "",
      updatedAt: "",
    });
    await store.removeApp(app.id, false);

    expect(await store.listApps()).toEqual([]);
    expect(await store.listGrants()).toEqual([]);
    await store.putApp(app);
    expect(await store.listThreads(app.id)).toEqual([]);
    expect((await store.getThread("t"))?.appId).not.toBe(app.id);
    const snap = await store.snapshot();
    expect(snap.log.compartments).toHaveLength(2);
    const old = snap.log.compartments.find((c) => c.removedAt)!;
    expect(
      snap.log.events
        .filter((e) => e.compartment === old.id)
        .map((e) => e.kind === "audit" && e.action),
    ).toEqual(["remove"]);
  });

  it("stores no transcript when set to Don't save, and prunes after N days", async () => {
    const store = await openStore();
    const app = installed({ transcriptsEnabled: false });
    await store.putApp(app);
    await store.addMessage({
      threadId: "t",
      appId: app.id,
      role: "user",
      text: "secret",
      at: new Date().toISOString(),
    });
    expect(await store.listAppMessages(app.id)).toEqual([]);

    await store.putApp({ ...app, transcriptsEnabled: true });
    const old = new Date(Date.now() - 40 * 86_400_000).toISOString();
    await store.putThread({
      id: "t",
      appId: app.id,
      title: "x",
      createdAt: old,
      updatedAt: old,
    });
    await store.addMessage({
      threadId: "t",
      appId: app.id,
      role: "user",
      text: "old",
      at: old,
    });
    await store.putThread({
      id: "u",
      appId: app.id,
      title: "y",
      createdAt: old,
      updatedAt: new Date().toISOString(),
    });
    await store.addMessage({
      threadId: "u",
      appId: app.id,
      role: "user",
      text: "new",
      at: new Date().toISOString(),
    });
    const cmp = (await store.history.activeFor(app.id))!.id;
    await store.setRetention(cmp, { kind: "days", days: 30 });

    expect((await store.listAppMessages(app.id)).map((m) => m.text)).toEqual([
      "new",
    ]);
    expect((await store.listThreads(app.id)).map((t) => t.id)).toEqual(["u"]);
    expect((await store.getApp(app.id))?.transcriptsEnabled).toBe(true);
  });
});

describe("the vault behind the older interface", () => {
  it("keeps sensitivity, sources and unknown fields when an old-style edit lands", async () => {
    const store = await openStore();
    await store.vault.put({
      ...createRecord({
        id: "r",
        kind: "memory",
        schema: "bf.memory.note/0",
        body: { text: "Knee is sore.", mood: "x" },
        provenance: {
          claim: "inferred",
          by: "assistant:m",
          at: "",
          sources: [{ compartment: "c" }],
        },
        policy: { labels: ["health"], confirmed: true },
      }),
      ext: { "x-wiki": { page: "health" } },
    });
    await store.updateRecord("r", withSensitive(true));
    const [item] = await store.listMemory();
    await store.putMemory({
      ...item,
      text: "Knee is better.",
      shareable: true,
    });

    const r = (await store.vault.get("r"))!;
    expect(r.rev).toBe(3);
    expect(r.body).toEqual({ text: "Knee is better.", mood: "x" });
    expect(r.policy.sensitivity).toBe("sensitive");
    expect(r.policy.shareable).toBe(false);
    expect(r.provenance.sources).toEqual([{ compartment: "c" }]);
    expect(r.ext).toEqual({ "x-wiki": { page: "health" } });
  });

  it("hides kinds and schemas it doesn't know, but keeps them", async () => {
    const store = await openStore();
    await store.vault.put(
      createRecord({
        id: "w",
        kind: "wiki-page",
        schema: "x.wiki/3",
        body: { md: "# Me" },
        provenance: { claim: "imported", by: "import:x", at: "" },
      }),
    );
    await store.vault.put(
      createRecord({
        id: "v",
        kind: "memory",
        schema: "bf.memory.note/9",
        body: { blocks: [] },
        provenance: { claim: "asserted", by: "user", at: "" },
      }),
    );
    expect(await store.listMemory()).toEqual([]);
    expect(
      (await store.snapshot()).vault.records.map((r) => r.id).sort(),
    ).toEqual(["v", "w"]);
  });

  it("deleting a memory leaves a tombstone with no content", async () => {
    const store = await openStore();
    await store.putMemory({
      id: "m",
      topic: "health",
      text: "Sore knee.",
      source: "user-stated",
      updatedAt: "",
      shareable: false,
      confirmed: true,
    });
    await store.deleteMemory("m");
    expect(await store.listMemory()).toEqual([]);
    const r = (await store.vault.get("m"))!;
    expect(r.deleted?.reason).toBe("user");
    expect(JSON.stringify(r)).not.toContain("Sore knee");
  });
});

describe("two starts at once (React runs start-up twice in development)", () => {
  it("migrating v1 from two connections at once lists each app once", async () => {
    const db = name();
    const app = await seedV1(db);
    const [a, b] = await Promise.all([HostStore.open(db), HostStore.open(db)]);
    expect((await a.listApps()).map((x) => x.id)).toEqual([app.id]);
    expect((await b.listMessages("t1")).map((m) => m.text)).toEqual([
      "one",
      "two",
      "three",
    ]);
    a.close();
    b.close();
  });

  it("finding or creating a compartment at once gives one compartment", async () => {
    const store = await openStore();
    const [x, y] = await Promise.all([
      store.history.ensure("https://a.example"),
      store.history.ensure("https://a.example"),
    ]);
    expect(x.id).toBe(y.id);
    expect((await store.history.compartments()).length).toBe(1);
  });

  it("repairs a log that already has two active compartments for one app", async () => {
    const store = await openStore();
    const app = installed();
    await store.putApp(app);
    const first = (await store.history.activeFor(app.id))!;
    await store.putGrant({
      appId: app.id,
      scope: "profile",
      grantedAt: "",
      duration: "until-revoked",
      grantedVia: "install",
    });
    const dup = {
      ...first,
      id: "cmp_dup",
      createdAt: "9999-01-01T00:00:00.000Z",
    };
    await store.history.putCompartment(dup);
    await store.history.putEvent({
      id: "grant:cmp_dup:email",
      kind: "grant",
      compartment: "cmp_dup",
      scope: "email",
      grantedAt: "",
      duration: "until-revoked",
    });
    await store.history.addMessage({
      id: "msg_x",
      rev: 1,
      createdAt: "",
      updatedAt: "",
      compartment: "cmp_dup",
      threadId: "t",
      role: "user",
      text: "hi",
      at: "",
    });
    expect(await store.listApps()).toHaveLength(2);

    await store.history.mergeDuplicates();
    expect(await store.listApps()).toHaveLength(1);
    expect((await store.listGrants(app.id)).map((g) => g.scope).sort()).toEqual(
      ["email", "profile"],
    );
    expect((await store.listAppMessages(app.id)).map((m) => m.text)).toEqual([
      "hi",
    ]);
    expect(
      (await store.history.events()).every((e) => e.compartment === first.id),
    ).toBe(true);
  });
});
