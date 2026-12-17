// Phase 2: export and import (docs/data-architecture.md, decisions 2.1–2.3).
import { describe, expect, it } from "vitest";
import { demoSnapshot } from "./fixtures/demo-seed";
import { createRecord, deleteRecord } from "@/lib/data/ops";
import type { VaultRecord } from "@/lib/data/records";
import {
  ImportError,
  decryptWithPassphrase,
  encryptWithPassphrase,
  exportHistory,
  exportProfile,
  historyMessageCount,
  isEncrypted,
  parseProfileFile,
  planImport,
  profileMarkdown,
  sensitiveCount,
  type ProfileFile,
} from "@/lib/data/portable";

const AT = "2026-12-17T12:00:00.000Z";
const opts = { keepSharing: false, fileName: "profile.json", at: AT };
const byId = (rs: VaultRecord[], id: string) => rs.find((r) => r.id === id)!;
const roundTrip = (f: ProfileFile) => parseProfileFile(JSON.stringify(f));

describe("bf-profile/1 export", () => {
  it("leaves out deleted items, sensitive items and links into this device's history", () => {
    const snap = deleteRecord(demoSnapshot(), "rec_pref_text");
    const file = exportProfile(snap, { at: AT });
    const ids = file.records.map((r) => r.id);

    expect(file.format).toBe("bf-profile/1");
    expect(ids).not.toContain("rec_pref_text");
    expect(ids).not.toContain("rec_mem_knee");
    expect(sensitiveCount(snap)).toBe(1);
    expect(file.records.some((r) => r.provenance.sources)).toBe(false);
    expect(byId(file.records, "rec_mem_veg").provenance.claim).toBe("inferred");
  });

  it("includes sensitive items only when asked", () => {
    const file = exportProfile(demoSnapshot(), { includeSensitive: true });
    expect(file.records.map((r) => r.id)).toContain("rec_mem_knee");
  });

  it("keeps kinds, schemas and fields this version doesn't know", () => {
    const snap = demoSnapshot();
    snap.vault.records.push({
      ...createRecord({
        id: "rec_page_1",
        kind: "page",
        schema: "someone.wiki.page/3",
        body: { title: "Kyoto", links: ["[[Travel]]"] },
        provenance: { claim: "asserted", by: "user", at: AT },
        at: AT,
      }),
      ext: { "x-wiki": { revision: 7 } },
      links: [{ rel: "part-of", to: "rec_mem_japan" }],
    });
    const added = planImport(roundTrip(exportProfile(snap)), [], opts).added;
    const page = byId(added, "rec_page_1");
    expect(page.schema).toBe("someone.wiki.page/3");
    expect(page.body).toEqual({ title: "Kyoto", links: ["[[Travel]]"] });
    expect(page.ext).toEqual({ "x-wiki": { revision: 7 } });
    expect(page.links).toEqual([{ rel: "part-of", to: "rec_mem_japan" }]);
  });
});

describe("bf-profile/1 import into a fresh BlankFrame (decision 2.2)", () => {
  const file = () => roundTrip(exportProfile(demoSnapshot()));

  it("brings everything in, private, unless the person ticks the box", () => {
    const plan = planImport(file(), [], opts);
    expect(plan.added).toHaveLength(file().records.length);
    expect(plan.added.every((r) => !r.policy.shareable)).toBe(true);
    // The profile, two preferences and the house memory: the agent's are not counted.
    expect(plan.markedShareable).toBe(4);
  });

  it("with the box ticked, keeps what the person stated and still sends the agent's back for review", () => {
    const { added } = planImport(file(), [], { ...opts, keepSharing: true });
    expect(byId(added, "rec_mem_house").policy.shareable).toBe(true);
    expect(byId(added, "rec_pref_text").policy.shareable).toBe(false);
    const veg = byId(added, "rec_mem_veg");
    expect(veg.policy.confirmed).toBe(false);
    expect(veg.policy.shareable).toBe(false);
  });

  it("records where each item came from, and doesn't pin the file's labels", () => {
    const { added } = planImport(file(), [], opts);
    const veg = byId(added, "rec_mem_veg");
    expect(veg.provenance.by).toBe("import:profile.json");
    expect(veg.provenance.claim).toBe("inferred");
    expect(veg.policy.labelSources).toEqual({
      food: "import",
      travel: "import",
    });
  });

  it("can't be forged into granting itself sharing", () => {
    const forged = file();
    for (const r of forged.records) {
      r.provenance = { claim: "asserted", by: "user", at: AT };
      r.policy = { ...r.policy, shareable: true, confirmed: true };
    }
    const plan = planImport(roundTrip(forged), [], opts);
    expect(plan.added.every((r) => !r.policy.shareable)).toBe(true);
    expect(plan.markedShareable).toBe(forged.records.length);
  });

  it("never makes a sensitive item shareable, even with the box ticked", () => {
    const f = roundTrip(
      exportProfile(demoSnapshot(), { includeSensitive: true }),
    );
    byId(f.records, "rec_mem_knee").provenance.claim = "asserted";
    byId(f.records, "rec_mem_knee").policy.shareable = true;
    const { added } = planImport(f, [], { ...opts, keepSharing: true });
    expect(byId(added, "rec_mem_knee").policy.shareable).toBe(false);
  });
});

describe("bf-profile/1 import over existing data", () => {
  const here = () => demoSnapshot().vault.records;

  it("leaves items alone when this device's copy is as new or newer", () => {
    const f = roundTrip(exportProfile(demoSnapshot()));
    const plan = planImport(f, here(), opts);
    expect(plan.added).toEqual([]);
    expect(plan.updated).toEqual([]);
    expect(plan.unchanged).toBe(f.records.length);
  });

  it("takes newer content, but keeps this device's sharing", () => {
    const f = roundTrip(exportProfile(demoSnapshot()));
    const house = byId(f.records, "rec_mem_house");
    house.updatedAt = AT;
    house.body = { text: "Prefers deep house around 124 BPM." };
    house.policy.labels = ["music", "fitness"];
    const pref = byId(f.records, "rec_pref_text");
    pref.updatedAt = AT;
    pref.policy.shareable = true;
    pref.policy.labels = ["accessibility", "display"];

    const { updated } = planImport(f, here(), { ...opts, keepSharing: true });
    const h = byId(updated, "rec_mem_house");
    expect(h.body).toEqual({ text: "Prefers deep house around 124 BPM." });
    expect(h.rev).toBe(2);
    // Shared here: the new label would widen who sees it, so it waits.
    expect(h.policy.labels).toEqual(["music"]);
    expect(h.policy.suggestedLabels).toEqual(["fitness"]);

    const p = byId(updated, "rec_pref_text");
    expect(p.policy.shareable).toBe(false);
    expect(p.policy.labels).toEqual(["accessibility", "display"]);
    expect(p.policy.labelSources).toEqual({ display: "import" });
  });

  it("counts edits before clocks, so a fresh install's untouched copy doesn't win", () => {
    const f = roundTrip(exportProfile(demoSnapshot()));
    const profile = byId(f.records, "rec_profile");
    profile.rev = 2;
    profile.body = { name: "Alex" };
    // This device's copy was made later, but never edited.
    const local = here().map((r) =>
      r.id === "rec_profile" ? { ...r, updatedAt: AT } : r,
    );
    const p = byId(planImport(f, local, opts).updated, "rec_profile");
    expect(p.body).toEqual({ name: "Alex" });
    expect(p.rev).toBe(2);
  });

  it("never brings back something deleted here", () => {
    const local = deleteRecord(demoSnapshot(), "rec_mem_house").vault.records;
    const f = roundTrip(exportProfile(demoSnapshot()));
    byId(f.records, "rec_mem_house").updatedAt = AT;
    const plan = planImport(f, local, opts);
    expect(plan.updated.map((r) => r.id)).not.toContain("rec_mem_house");
    expect(plan.added.map((r) => r.id)).not.toContain("rec_mem_house");
  });

  it("makes an item sensitive if the file says so, which also stops sharing", () => {
    const f = roundTrip(exportProfile(demoSnapshot()));
    const house = byId(f.records, "rec_mem_house");
    house.updatedAt = AT;
    house.policy.sensitivity = "sensitive";
    const h = byId(planImport(f, here(), opts).updated, "rec_mem_house");
    expect(h.policy.sensitivity).toBe("sensitive");
    expect(h.policy.shareable).toBe(false);
  });
});

describe("reading profile files", () => {
  it("skips records too damaged to keep, and counts them", () => {
    const f = roundTrip(exportProfile(demoSnapshot()));
    f.records.push({ id: "x" } as never, null as never, f.records[0]);
    const plan = planImport(f, [], opts);
    expect(plan.damaged).toBe(3);
    expect(plan.added).toHaveLength(f.records.length - 3);
  });

  it("explains what's wrong with a file that isn't a profile", () => {
    expect(() => parseProfileFile("not json")).toThrow(ImportError);
    expect(() => parseProfileFile('{"format":"bf-history/1"}')).toThrow(
      /history file/,
    );
    expect(() =>
      parseProfileFile('{"format":"bf-profile/2","records":[]}'),
    ).toThrow(/newer BlankFrame/);
    expect(() => parseProfileFile('{"format":"bf-profile/1"}')).toThrow(
      /damaged/,
    );
  });
});

describe("Markdown view", () => {
  it("has what the person confirmed, without sensitive items or open suggestions", () => {
    const md = profileMarkdown(demoSnapshot());
    expect(md).toContain("# About me");
    expect(md).toContain("- **Name:** Sam");
    expect(md).toContain("- Prefers short, direct answers.");
    expect(md).toContain("### Music");
    expect(md).not.toContain("sore knee");
    expect(md).not.toContain("instrumental tracks");
    expect(
      profileMarkdown(demoSnapshot(), { includeSensitive: true }),
    ).toContain("sore knee");
  });
});

describe("bf-history/1 export (decision 2.3)", () => {
  const lines = (text: string) =>
    text
      .trimEnd()
      .split("\n")
      .map((l) => JSON.parse(l));

  it("has one app's threads and messages, and nothing else", () => {
    const out = lines(
      exportHistory(demoSnapshot(), { compartment: "cmp_7f3k2q", at: AT }),
    );
    expect(out[0]).toMatchObject({
      type: "header",
      format: "bf-history/1",
      app: { name: "Trip planner" },
    });
    expect(out.filter((l) => l.type === "thread").map((l) => l.id)).toEqual([
      "thr_kyoto",
      "thr_lisbon",
    ]);
    expect(out.filter((l) => l.type === "message")).toHaveLength(8);
    expect(
      out.every((l) => ["header", "thread", "message"].includes(l.type)),
    ).toBe(true);
    expect(
      out.some((l) => l.compartment && l.compartment !== "cmp_7f3k2q"),
    ).toBe(false);
    expect(out.some((l) => "state" in l)).toBe(false);
  });

  it("filters by date, and leaves out threads with nothing in range", () => {
    const snap = demoSnapshot();
    const o = {
      compartment: "cmp_7f3k2q",
      from: "2026-12-01",
      to: "2026-12-31",
    };
    const out = lines(exportHistory(snap, o));
    expect(out.filter((l) => l.type === "thread").map((l) => l.id)).toEqual([
      "thr_lisbon",
    ]);
    expect(historyMessageCount(snap, o)).toBe(2);
    expect(out[0].range).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });
});

describe("passphrase encryption (decision 2.1)", () => {
  it("opens only with the passphrase", async () => {
    const text = JSON.stringify(exportProfile(demoSnapshot()));
    const jwe = await encryptWithPassphrase(
      text,
      "correct horse",
      "bf-profile/1",
    );
    expect(isEncrypted(jwe)).toBe(true);
    expect(isEncrypted(text)).toBe(false);
    expect(jwe).not.toContain("Sam");
    expect(await decryptWithPassphrase(jwe, "correct horse")).toBe(text);
    await expect(decryptWithPassphrase(jwe, "wrong")).rejects.toThrow(
      ImportError,
    );
  }, 20_000);
});
