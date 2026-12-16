// Edge cases from the Phase 1 review: what an app can reach in the log, what
// survives removal and reinstall, tombstones, and "Don't save".
import { describe, expect, it, vi } from "vitest";
import { openDB } from "idb";
import { Host } from "@/lib/host/host";
import { GrantManager } from "@/lib/host/grants";
import { Relay } from "@/lib/host/relay/relay";
import { HostStore } from "@/lib/host/store";
import { appsThatCanSee } from "@/lib/data/ops";
import { ASSISTANT } from "@/lib/data/records";
import { collect, installed, openStore, sseFetch, userData } from "./helpers";

let n = 0;
const name = () => `integrity-${Date.now()}-${n++}`;

const reply = (threadId: string) => [
  { type: "RUN_STARTED", threadId, runId: "r" },
  { type: "TEXT_MESSAGE_START", messageId: "m1", role: "assistant" },
  { type: "TEXT_MESSAGE_CONTENT", messageId: "m1", delta: "Hi" },
  { type: "TEXT_MESSAGE_END", messageId: "m1" },
  { type: "RUN_FINISHED", threadId, runId: "r", outcome: { type: "success" } },
];

async function setup() {
  const store = await openStore();
  const grants = new GrantManager(store);
  const app = installed();
  await store.putApp(app);
  const { fetchImpl, calls } = sseFetch(reply("t1"));
  const relay = new Relay({
    store,
    grants,
    getUserData: async () => userData,
    getToken: async () => "tok",
    fetchImpl,
  });
  const say = (threadId: string, content: string, a = app) =>
    collect(relay.run(a, { threadId, messages: [{ role: "user", content }] }));
  const sentHistory = (i: number) =>
    (
      JSON.parse(String(calls[i].init.body)).messages as { content: string }[]
    ).map((m) => m.content);
  return { store, grants, app, relay, calls, say, sentHistory };
}

const errorOf = (events: unknown[]) =>
  (events as { event: { type: string; message?: string } }[]).find(
    (e) => e.event.type === "RUN_ERROR",
  )?.event.message;

describe("an app's reach in the log", () => {
  it("a reinstall can't continue a thread from the earlier install, even in the same session", async () => {
    const { store, relay, app, say } = await setup();
    await say("T", "old secret");
    await store.removeApp(app.id, false);
    // Host.removeApp also clears the relay's copy; the store refuses the move
    // into the new compartment even without that.
    relay.forgetApp(app.id);
    await store.putApp(app);
    expect(errorOf(await say("T", "again"))).toBe(
      "That thread belongs to another app.",
    );
    // The old conversation stays where it was, under the removed install.
    const snap = await store.snapshot();
    const old = snap.log.compartments.find((c) => c.removedAt)!;
    expect(snap.log.threads.find((t) => t.id === "T")?.compartment).toBe(
      old.id,
    );
  });

  it("after a conversation is deleted, the next run doesn't hand the app the old messages", async () => {
    const { store, relay, say, sentHistory } = await setup();
    await say("T", "first");
    await store.deleteThread("T");
    relay.forgetThread("T"); // as Host.deleteThread does
    await say("T", "second");
    expect(sentHistory(1)).toEqual(["second"]);
    expect((await store.listMessages("T")).map((m) => m.text)).toEqual([
      "second",
      "Hi",
    ]);
  });

  it("an app can't use the agent's thread, before or after it exists", async () => {
    const { store, app, say } = await setup();
    expect(errorOf(await say(ASSISTANT.thread, "let me in"))).toBe(
      "That thread belongs to another app.",
    );
    await expect(
      store.addMessage({
        threadId: ASSISTANT.thread,
        appId: app.id,
        role: "user",
        text: "x",
        at: new Date().toISOString(),
      }),
    ).rejects.toThrow(/another app/);
    await store.addAssistantMessage({
      role: "user",
      text: "private to agent",
      at: new Date().toISOString(),
    });
    expect(errorOf(await say(ASSISTANT.thread, "again"))).toBe(
      "That thread belongs to another app.",
    );
    expect((await store.listAssistantMessages()).map((m) => m.text)).toEqual([
      "private to agent",
    ]);
  });

  it("an app can't add to another app's thread", async () => {
    const { store, app, say } = await setup();
    await say("T", "mine");
    const other = installed(
      { id: "https://other.example" },
      { id: "https://other.example", origin: "https://other.example" },
    );
    await store.putApp(other);
    await expect(
      store.addMessage({
        threadId: "T",
        appId: other.id,
        role: "user",
        text: "intruder",
        at: new Date().toISOString(),
      }),
    ).rejects.toThrow(/another app/);
    expect((await store.listMessages("T")).map((m) => m.text)).not.toContain(
      "intruder",
    );
    expect((await store.getThread("T"))?.appId).toBe(app.id);
  });
});

describe("removal", () => {
  it("writes after removal leave nothing behind, and a reinstall starts with no permissions", async () => {
    const store = await openStore();
    const app = installed();
    await store.putApp(app);
    await store.removeApp(app.id, true);
    // Late writes: a usage tick, a transcript, a thread, an audit, a grant.
    await store.addUsage({ appId: app.id, start: 1, end: 2 });
    await store.addMessage({
      threadId: "t",
      appId: app.id,
      role: "user",
      text: "late",
      at: new Date().toISOString(),
    });
    await store.putThread({
      id: "t",
      appId: app.id,
      title: "late",
      createdAt: "",
      updatedAt: "",
    });
    await store.appendAudit({ appId: app.id, kind: "audio-stop" });
    await store.putGrant({
      appId: app.id,
      scope: "profile",
      grantedAt: "",
      duration: "until-revoked",
      grantedVia: "runtime",
    });
    const snap = await store.snapshot();
    expect(snap.log.threads).toEqual([]);
    expect(snap.log.messages).toEqual([]);

    await store.putApp(app);
    expect(await store.listGrants(app.id)).toEqual([]);
    expect(await store.listAudit(app.id)).toEqual([]);
    expect(await store.listUsage(app.id)).toEqual([]);
  });

  it("a removed app's history never counts as able to see anything", async () => {
    const store = await openStore();
    const app = installed();
    await store.putApp(app);
    await store.putMemory({
      id: "m",
      topic: "music",
      text: "x",
      source: "user-stated",
      updatedAt: "",
      shareable: true,
      confirmed: true,
    });
    await store.putGrant({
      appId: app.id,
      scope: "context.memory.read:music",
      grantedAt: "",
      duration: "until-revoked",
      grantedVia: "runtime",
    });
    const snap = await store.snapshot();
    const c = snap.log.compartments[0];
    // Even if a grant were left behind, a removed install isn't counted.
    const removed = {
      ...snap,
      log: { ...snap.log, compartments: [{ ...c, removedAt: "2026-01-01" }] },
    };
    expect(appsThatCanSee(removed, snap.vault.records[0])).toEqual([]);
  });
});

describe("tombstones", () => {
  it("a stale copy can't bring a deleted memory back", async () => {
    const store = await openStore();
    const item = {
      id: "m",
      topic: "health",
      text: "secret",
      source: "user-stated" as const,
      updatedAt: "",
      shareable: true,
      confirmed: true,
    };
    await store.putMemory(item);
    await store.deleteMemory("m");
    await store.putMemory(item);
    await store.addSuggestedMemory({
      id: "m",
      topic: "health",
      text: "secret",
      by: "assistant:x",
    });
    expect(await store.listMemory()).toEqual([]);
    const r = (await store.vault.get("m"))!;
    expect(r.deleted).toBeDefined();
    expect(JSON.stringify(r)).not.toContain("secret");
  });

  it("the same holds for preferences", async () => {
    const store = await openStore();
    const p = {
      id: "p",
      group: "units",
      text: "Uses miles.",
      source: "user-stated" as const,
      updatedAt: "",
      shareable: true,
    };
    await store.putPreference(p);
    await store.vault.remove("p");
    await store.putPreference(p);
    expect(await store.listPreferences()).toEqual([]);
  });
});

describe("Don't save", () => {
  it("stores no thread title or state either", async () => {
    const store = await openStore();
    const app = installed({ transcriptsEnabled: false });
    await store.putApp(app);
    await store.putThread({
      id: "t",
      appId: app.id,
      title: "My private first message",
      createdAt: "",
      updatedAt: "",
      lastState: { x: 1 },
    });
    expect(await store.getThread("t")).toBeUndefined();
  });

  it("applies to the agent's own conversation", async () => {
    const store = await openStore();
    await store.addAssistantMessage({
      role: "user",
      text: "one",
      at: new Date().toISOString(),
    });
    await store.setRetention(ASSISTANT.compartment, { kind: "off" });
    await store.addAssistantMessage({
      role: "user",
      text: "two",
      at: new Date().toISOString(),
    });
    expect(await store.listAssistantMessages()).toEqual([]);
  });

  it("an app update from a stale copy doesn't turn saving back on, or lose 'N days'", async () => {
    const store = await openStore();
    const app = installed();
    await store.putApp(app);
    const cmp = (await store.history.activeFor(app.id))!.id;
    await store.setRetention(cmp, { kind: "days", days: 30 });
    await store.putApp(
      { ...app, descriptor: { ...app.descriptor, name: "Renamed" } },
      { transcripts: "keep" },
    );
    expect((await store.compartment(cmp))?.retention).toEqual({
      kind: "days",
      days: 30,
    });
    await store.setRetention(cmp, { kind: "off" });
    await store.putApp(app, { transcripts: "keep" });
    expect((await store.getApp(app.id))?.transcriptsEnabled).toBe(false);
  });

  it("migrating an app whose transcripts were off copies no thread", async () => {
    const db = name();
    const v1 = await openDB(db, 1, {
      upgrade(d) {
        for (const s of ["apps", "memory", "preferences", "kv"])
          d.createObjectStore(s, s === "kv" ? undefined : { keyPath: "id" });
        d.createObjectStore("threads", { keyPath: "id" });
        d.createObjectStore("grants", { keyPath: ["appId", "scope"] });
      },
    });
    const app = installed({ transcriptsEnabled: false });
    await v1.put("apps", app);
    await v1.put("threads", {
      id: "t",
      appId: app.id,
      title: "private title",
      createdAt: "",
      updatedAt: "",
    });
    await v1.put("grants", {
      appId: "https://gone.example",
      scope: "profile",
      grantedAt: "",
      duration: "until-revoked",
      grantedVia: "install",
    });
    v1.close();
    const store = await HostStore.open(db);
    expect(await store.getThread("t")).toBeUndefined();
    // A removed app keeps no permissions after the move.
    expect(
      (await store.snapshot()).log.events.filter((e) => e.kind === "grant"),
    ).toEqual([]);
    store.close();
  });
});

describe("the host", () => {
  it("a one-time grant is used up by an app's pull too (bf/context/get)", async () => {
    const host = new Host("http://localhost:3000");
    await host.init(name());
    await host.store.putApp(
      installed(
        {},
        { scopes: { install: [], runtime: ["context.memory.read:music"] } },
      ),
    );
    await host.reloadHistory();
    await host.grants.grant(
      "https://app.example",
      "context.memory.read:music",
      { via: "runtime", duration: "once" },
    );
    expect(
      (await host.contextForView("https://app.example")).map((e) => e.scope),
    ).toEqual(["context.memory.read:music"]);
    expect(await host.contextForView("https://app.example")).toEqual([]);
  });

  it("starts once, however many times init is called", async () => {
    const host = new Host("http://localhost:3000");
    const db = name();
    await Promise.all([host.init(db), host.init(db)]);
    expect(
      (await host.store.listMemory()).filter((m) => m.id === "mem_music_1"),
    ).toHaveLength(1);
  });

  it("the agent's conversation on screen follows a change made in Your data", async () => {
    const host = new Host("http://localhost:3000");
    await host.init(name());
    await host.store.addAssistantMessage({
      role: "user",
      text: "hello",
      at: new Date().toISOString(),
    });
    await host.reloadHistory();
    expect(host.getState().assistant.messages).toHaveLength(1);
    await host.deleteThread(ASSISTANT.thread);
    expect(host.getState().assistant.messages).toEqual([]);
  });

  it("won't remove an installed app's history without removing the app", async () => {
    const host = new Host("http://localhost:3000");
    await host.init(name());
    const app = installed();
    await host.store.putApp(app);
    const cmp = (await host.store.history.activeFor(app.id))!.id;
    await expect(host.removeHistory(cmp)).rejects.toThrow(/Remove the app/);
  });
});

describe("small things", () => {
  it("expiry compares as time, whatever the offset", async () => {
    const store = await openStore();
    await store.vault.put({
      ...(await (async () => {
        await store.putMemory({
          id: "m",
          topic: "x",
          text: "t",
          source: "user-stated",
          updatedAt: "",
          shareable: true,
          confirmed: true,
        });
        return (await store.vault.get("m"))!;
      })()),
      policy: {
        shareable: true,
        confirmed: true,
        sensitivity: "normal",
        labels: ["x"],
        expiresAt: "2999-01-01T00:00:00+05:00",
      },
    });
    expect(await store.listMemory()).toHaveLength(1);
  });

  it("merging duplicate compartments keeps the newer grant", async () => {
    const store = await openStore();
    const app = installed();
    await store.putApp(app);
    const keep = (await store.history.activeFor(app.id))!;
    await store.putGrant({
      appId: app.id,
      scope: "profile",
      grantedAt: "2026-01-01T00:00:00Z",
      duration: "once",
      grantedVia: "runtime",
    });
    await store.history.putCompartment({
      ...keep,
      id: "cmp_dup",
      createdAt: "9999-01-01T00:00:00Z",
    });
    await store.history.putEvent({
      id: "grant:cmp_dup:profile",
      kind: "grant",
      compartment: "cmp_dup",
      scope: "profile",
      grantedAt: "2026-06-01T00:00:00Z",
      duration: "until-revoked",
    });
    await store.history.mergeDuplicates();
    expect((await store.listGrants(app.id)).map((g) => g.duration)).toEqual([
      "until-revoked",
    ]);
  });
});

describe("apps can only ask for what they declared", () => {
  const MUSIC = "context.memory.read:music";
  const TRAVEL = "context.memory.read:travel";

  async function hostWith(declared: {
    install?: string[];
    runtime?: string[];
  }) {
    const host = new Host("http://localhost:3000");
    await host.init(name());
    const app = installed(
      {},
      {
        scopes: {
          install: declared.install ?? [],
          runtime: declared.runtime ?? [],
        },
      },
    );
    await host.store.putApp(app);
    await host.reloadHistory();
    return { host, app };
  }

  it("refuses an undeclared scope without prompting or counting it as the user's refusal", async () => {
    const { host, app } = await hostWith({ runtime: [MUSIC] });
    const result = await host.requestConsent(app.id, [TRAVEL]);
    expect(result).toEqual({ granted: [], denied: [TRAVEL] });
    expect(host.getState().consent).toBeUndefined();
    expect(await host.listGrants(app.id)).toEqual([]);
    expect(
      (await host.store.listAudit(app.id)).filter((a) => a.scope === TRAVEL),
    ).toEqual([]);
  });

  it("prompts only for the declared part of a mixed request", async () => {
    const { host, app } = await hostWith({ runtime: [MUSIC] });
    const pending = host.requestConsent(app.id, [
      MUSIC,
      TRAVEL,
      "device.camera",
    ]);
    await vi.waitFor(() => expect(host.getState().consent).toBeDefined());
    const consent = host.getState().consent!;
    expect(consent.items.map((i) => i.scope)).toEqual([MUSIC]);
    host.resolveConsent(consent.id, { [MUSIC]: "once" });
    expect(await pending).toEqual({
      granted: [MUSIC],
      denied: [TRAVEL, "device.camera"],
    });
  });

  it("a broad declared scope covers a narrow request, but there's no broad memory scope", async () => {
    const { host, app } = await hostWith({
      install: ["context.preferences.read"],
    });
    expect(host.declares(app.id, "context.preferences.read:units")).toBe(true);
    expect(host.declares(app.id, MUSIC)).toBe(false);
    const memory = await hostWith({ runtime: ["context.memory.read"] });
    expect(memory.host.declares(memory.app.id, MUSIC)).toBe(false);
  });

  it("an old grant for an undeclared scope isn't delivered on a pull", async () => {
    const { host, app } = await hostWith({ runtime: [MUSIC] });
    await host.grants.grant(app.id, MUSIC, { via: "runtime" });
    await host.grants.grant(app.id, TRAVEL, { via: "runtime" });
    expect((await host.contextForView(app.id)).map((e) => e.scope)).toEqual([
      MUSIC,
    ]);
  });

  it("delivers nothing to an app that isn't installed", async () => {
    const host = new Host("http://localhost:3000");
    await host.init(name());
    await host.grants.grant("https://gone.example", MUSIC, { via: "runtime" });
    expect(await host.contextForView("https://gone.example")).toEqual([]);
  });
});
