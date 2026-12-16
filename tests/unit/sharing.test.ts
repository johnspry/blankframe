// The two-key rule: something reaches an app only when the app holds a
// matching grant (Interaction Log) AND the record's own policy allows it
// (Profile Vault). What the "Your data" panel says is shared must match what
// is actually delivered.
import { describe, expect, it } from "vitest";
import {
  buildContextEntries,
  envelopeFor,
  type UserData,
} from "@/lib/bf/context";
import {
  appsThatCanSee,
  createRecord,
  tombstone,
  withSensitive,
  withShareable,
} from "@/lib/data/ops";
import { SCHEMA, type VaultRecord } from "@/lib/data/records";
import { GrantManager } from "@/lib/host/grants";
import type { HostStore } from "@/lib/host/store";
import { installed, openStore } from "./helpers";

const memory = (
  id: string,
  labels: string[],
  policy: Partial<VaultRecord["policy"]> = {},
  claim = "asserted",
) =>
  createRecord({
    id,
    kind: "memory",
    schema: SCHEMA.memoryNote,
    body: { text: `text of ${id}` },
    provenance: { claim, by: "user", at: "" },
    policy: { labels, shareable: true, ...policy },
  });

/** What apps may receive, as the host builds it (Host.userData). */
async function appFacing(store: HostStore): Promise<UserData> {
  return {
    profile: await store.getShareableProfile(),
    preferences: await store.listPreferences(),
    memory: await store.listMemory(),
  };
}

async function delivered(store: HostStore, scope: string): Promise<string[]> {
  const env = envelopeFor(scope, await appFacing(store));
  return env?.items?.map((i) => i.text) ?? Object.values(env?.claims ?? {});
}

describe("memories: both keys must say yes", () => {
  const cases: [string, VaultRecord, boolean][] = [
    ["shareable and confirmed", memory("ok", ["travel"]), true],
    ["private", memory("private", ["travel"], { shareable: false }), false],
    [
      "sensitive",
      memory("sens", ["travel"], { sensitivity: "sensitive" }),
      false,
    ],
    [
      "suggested, not confirmed",
      memory("sugg", ["travel"], { confirmed: false }, "inferred"),
      false,
    ],
    [
      "expired",
      memory("old", ["travel"], { expiresAt: "2000-01-01T00:00:00.000Z" }),
      false,
    ],
    [
      "not yet expired",
      memory("later", ["travel"], { expiresAt: "2999-01-01T00:00:00.000Z" }),
      true,
    ],
    ["deleted", tombstone(memory("gone", ["travel"])), false],
    ["second label matches", memory("multi", ["food", "travel"]), true],
    ["other label only", memory("food", ["food"]), false],
    [
      "imported, not yet confirmed",
      memory("imp", ["travel"], { confirmed: false }, "imported"),
      false,
    ],
    [
      "unknown body schema",
      { ...memory("v9", ["travel"]), schema: "bf.memory.note/9" },
      false,
    ],
  ];

  for (const [name, record, sent] of cases) {
    it(`${name}: ${sent ? "sent" : "not sent"}, and the panel agrees`, async () => {
      const store = await openStore();
      const app = installed();
      await store.putApp(app);
      await store.putGrant({
        appId: app.id,
        scope: "context.memory.read:travel",
        grantedAt: "",
        duration: "until-revoked",
        grantedVia: "runtime",
      });
      await store.vault.put(record);

      const text = `text of ${record.id}`;
      expect(
        (await delivered(store, "context.memory.read:travel")).includes(text),
      ).toBe(sent);
      const snap = await store.snapshot();
      const r = snap.vault.records.find((x) => x.id === record.id)!;
      expect(appsThatCanSee(snap, r).map((c) => c.appId)).toEqual(
        sent ? [app.id] : [],
      );
    });
  }

  it("without a grant nothing is sent, however shareable the item", async () => {
    const store = await openStore();
    await store.vault.put(memory("ok", ["travel"]));
    expect(buildContextEntries([], await appFacing(store))).toEqual([]);
    const snap = await store.snapshot();
    expect(appsThatCanSee(snap, snap.vault.records[0])).toEqual([]);
  });

  it("an expired grant counts for nothing, in delivery and in the panel", async () => {
    const store = await openStore();
    const app = installed();
    await store.putApp(app);
    await store.putGrant({
      appId: app.id,
      scope: "context.memory.read:travel",
      grantedAt: "",
      duration: "until-revoked",
      grantedVia: "runtime",
      expiresAt: "2000-01-01T00:00:00.000Z",
    });
    await store.vault.put(memory("ok", ["travel"]));
    const grants = new GrantManager(store);
    expect(await grants.takeForDelivery(app.id)).toEqual([]);
    const snap = await store.snapshot();
    expect(appsThatCanSee(snap, snap.vault.records[0])).toEqual([]);
  });

  it("there is no all-memories scope: a bare memory grant matches nothing", async () => {
    const store = await openStore();
    await store.vault.put(memory("ok", ["travel"]));
    expect(await delivered(store, "context.memory.read")).toEqual([]);
  });

  it("marking an item sensitive stops it at once; un-marking leaves it private", async () => {
    const store = await openStore();
    await store.vault.put(memory("m", ["travel"]));
    await store.updateRecord("m", withSensitive(true));
    expect(await delivered(store, "context.memory.read:travel")).toEqual([]);
    await store.updateRecord("m", withSensitive(false));
    expect(await delivered(store, "context.memory.read:travel")).toEqual([]);
    await store.updateRecord("m", withShareable(true));
    expect(await delivered(store, "context.memory.read:travel")).toEqual([
      "text of m",
    ]);
  });

  it("an old-style edit keeps the other labels", async () => {
    const store = await openStore();
    await store.vault.put(memory("m", ["food", "travel"]));
    const [item] = await store.listMemory();
    await store.putMemory({ ...item, text: "edited" });
    expect((await store.vault.get("m"))!.policy.labels).toEqual([
      "food",
      "travel",
    ]);
    expect(await delivered(store, "context.memory.read:travel")).toEqual([
      "edited",
    ]);
  });
});

describe("the profile: its own policy counts too", () => {
  const profile = {
    name: "Sam",
    timeZone: "Europe/London",
    email: "sam@example.com",
  };

  it("is sent for a profile grant while the record is shareable", async () => {
    const store = await openStore();
    await store.setProfile(profile);
    expect(await delivered(store, "profile")).toEqual(["Sam", "Europe/London"]);
    expect(await delivered(store, "email")).toEqual(["sam@example.com"]);
  });

  for (const [name, edit] of [
    ["not shareable", withShareable(false)],
    ["sensitive", withSensitive(true)],
  ] as const) {
    it(`sends nothing when the record is ${name}, though the app may hold the grant`, async () => {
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
      await store.setProfile(profile);
      await store.updateRecord("rec_profile", edit);
      expect(await delivered(store, "profile")).toEqual([]);
      expect(await delivered(store, "email")).toEqual([]);
      // You still see your own profile.
      expect((await store.getProfile()).name).toBe("Sam");
      const snap = await store.snapshot();
      expect(
        appsThatCanSee(
          snap,
          snap.vault.records.find((r) => r.kind === "profile")!,
        ),
      ).toEqual([]);
    });
  }

  it("the panel counts an email grant as seeing the profile", async () => {
    const store = await openStore();
    const app = installed();
    await store.putApp(app);
    await store.putGrant({
      appId: app.id,
      scope: "email",
      grantedAt: "",
      duration: "until-revoked",
      grantedVia: "install",
    });
    await store.setProfile(profile);
    const snap = await store.snapshot();
    expect(
      appsThatCanSee(snap, snap.vault.records[0]).map((c) => c.appId),
    ).toEqual([app.id]);
  });
});

describe("preferences", () => {
  it("a group grant sends that group; the broad grant sends every shareable one", async () => {
    const store = await openStore();
    await store.putPreference({
      id: "a",
      group: "units",
      text: "Uses kilometres.",
      source: "user-stated",
      updatedAt: "",
      shareable: true,
    });
    await store.putPreference({
      id: "b",
      group: "accessibility",
      text: "Prefers reduced motion.",
      source: "user-stated",
      updatedAt: "",
      shareable: true,
    });
    await store.putPreference({
      id: "c",
      group: "units",
      text: "Private one.",
      source: "user-stated",
      updatedAt: "",
      shareable: false,
    });
    expect(await delivered(store, "context.preferences.read:units")).toEqual([
      "Uses kilometres.",
    ]);
    expect((await delivered(store, "context.preferences.read")).sort()).toEqual(
      ["Prefers reduced motion.", "Uses kilometres."],
    );
    await store.updateRecord("a", withSensitive(true));
    expect(await delivered(store, "context.preferences.read:units")).toEqual(
      [],
    );
  });
});
