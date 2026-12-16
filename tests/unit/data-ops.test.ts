// Phase 1 data rules, as the "Your data" panel applies them to sample data.
import { describe, expect, it } from "vitest";
import { demoSnapshot } from "./fixtures/demo-seed";
import {
  appsThatCanSee,
  confirmRecord,
  deleteRecord,
  deleteThread,
  isShareable,
  removeCompartment,
  resolveSource,
  revokeGrant,
  setSensitive,
  setShareable,
  setText,
} from "@/lib/data/ops";

const rec = (snap: ReturnType<typeof demoSnapshot>, id: string) =>
  snap.vault.records.find((r) => r.id === id)!;

describe("Profile Vault rules", () => {
  it("keeps agent suggestions private until confirmed", () => {
    let snap = demoSnapshot();
    snap = setShareable(snap, "rec_mem_vocals", true);
    expect(isShareable(rec(snap, "rec_mem_vocals"))).toBe(false);
    snap = confirmRecord(snap, "rec_mem_vocals");
    expect(isShareable(rec(snap, "rec_mem_vocals"))).toBe(true);
    expect(
      appsThatCanSee(snap, rec(snap, "rec_mem_vocals")).map((c) => c.name),
    ).toEqual(["Night Deck"]);
  });

  it("never shares sensitive items, and marking sensitive turns sharing off", () => {
    let snap = setSensitive(demoSnapshot(), "rec_mem_house", true);
    const r = rec(snap, "rec_mem_house");
    expect(r.policy.shareable).toBe(false);
    expect(appsThatCanSee(snap, r)).toEqual([]);
    snap = setShareable(snap, "rec_mem_house", true);
    expect(isShareable(rec(snap, "rec_mem_house"))).toBe(false);
  });

  it("bumps the revision on edit", () => {
    const snap = setText(demoSnapshot(), "rec_mem_house", "Prefers 124 BPM.");
    expect(rec(snap, "rec_mem_house")).toMatchObject({
      rev: 2,
      body: { text: "Prefers 124 BPM." },
    });
  });

  it("leaves a tombstone with no content when an item is deleted", () => {
    const snap = deleteRecord(demoSnapshot(), "rec_mem_knee");
    const t = rec(snap, "rec_mem_knee");
    expect(t.deleted?.reason).toBe("user");
    expect(t.body).toBeNull();
    expect(t.provenance.sources).toBeUndefined();
    expect(JSON.stringify(t)).not.toContain("sore knee");
    // A tombstone can't be edited back to life.
    expect(
      rec(setText(snap, "rec_mem_knee", "x"), "rec_mem_knee").body,
    ).toBeNull();
  });

  it("keeps unknown kinds, schemas and ext fields as they are", () => {
    const snap = demoSnapshot();
    snap.vault.records.push({
      ...rec(snap, "rec_mem_house"),
      id: "rec_future",
      kind: "page",
      schema: "someone.wiki.page/3",
      mediaType: "text/markdown",
      body: "# Music\n\nSee [[sets]].",
      ext: { wiki: { backlinks: 4 } },
    });
    const after = confirmRecord(
      setShareable(snap, "rec_mem_house", false),
      "rec_mem_house",
    );
    expect(rec(after, "rec_future")).toEqual(rec(snap, "rec_future"));
  });
});

describe("Interaction Log rules", () => {
  it("removes exactly one compartment and everything in it", () => {
    const before = demoSnapshot();
    const snap = removeCompartment(before, "cmp_7f3k2q");
    expect(snap.log.compartments).toHaveLength(
      before.log.compartments.length - 1,
    );
    for (const list of [snap.log.threads, snap.log.messages, snap.log.events]) {
      expect(list.some((x) => x.compartment === "cmp_7f3k2q")).toBe(false);
    }
    expect(snap.log.threads.some((t) => t.compartment === "cmp_9m1x8d")).toBe(
      true,
    );
  });

  it("keeps memories when their source goes, and says the source was deleted", () => {
    const ref = rec(demoSnapshot(), "rec_mem_veg").provenance.sources![0];
    expect(resolveSource(demoSnapshot(), ref)).toMatchObject({
      status: "ok",
      threadTitle: "Kyoto in April",
    });
    for (const snap of [
      removeCompartment(demoSnapshot(), "cmp_7f3k2q"),
      deleteThread(demoSnapshot(), "thr_kyoto"),
    ]) {
      expect(rec(snap, "rec_mem_veg").body).toEqual({ text: "Is vegetarian." });
      expect(resolveSource(snap, ref)).toEqual({ status: "deleted" });
    }
  });

  it("stops sharing when a grant is turned off, and logs it", () => {
    let snap = demoSnapshot();
    expect(
      appsThatCanSee(snap, rec(snap, "rec_mem_house")).map((c) => c.name),
    ).toEqual(["Night Deck"]);
    snap = revokeGrant(snap, "ev_3");
    expect(appsThatCanSee(snap, rec(snap, "rec_mem_house"))).toEqual([]);
    expect(snap.log.events.at(-1)).toMatchObject({
      kind: "audit",
      action: "revoke",
      scope: "context.memory.read:music",
    });
  });
});
