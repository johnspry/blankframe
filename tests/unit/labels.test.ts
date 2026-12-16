// Who set each label, and the one-way rule: the agent may make an item more
// private on its own, never less (docs/sharing-model.md).
import { describe, expect, it } from "vitest";
import {
  acceptSuggestedLabel,
  addLabel,
  bump,
  createRecord,
  dismissSuggestedLabel,
  labelSourceOf,
  removeLabel,
  tombstone,
} from "@/lib/data/ops";
import { recordFromMemory } from "@/lib/data/legacy";
import { SCHEMA, type VaultRecord } from "@/lib/data/records";
import type { MemoryItem } from "@/lib/bf/context";
import { openStore } from "./helpers";

const memory = (policy: Partial<VaultRecord["policy"]> = {}) =>
  createRecord({
    id: "rec_1",
    kind: "memory",
    schema: SCHEMA.memoryNote,
    body: { text: "Likes deep house." },
    provenance: { claim: "asserted", by: "user", at: "2026-01-01T00:00:00Z" },
    policy: { labels: ["music"], ...policy },
  });

const item = (over: Partial<MemoryItem> = {}): MemoryItem => ({
  id: "rec_1",
  topic: "music",
  text: "Likes deep house.",
  source: "user-stated",
  updatedAt: "2026-01-01T00:00:00Z",
  shareable: false,
  confirmed: true,
  ...over,
});

describe("label sources", () => {
  it("a label with no recorded source counts as the person's", () => {
    expect(labelSourceOf(memory(), "music")).toBe("user");
  });

  it("the agent labels a private item directly", () => {
    const r = addLabel("focus", "agent")(memory());
    expect(r.policy.labels).toEqual(["music", "focus"]);
    expect(labelSourceOf(r, "focus")).toBe("agent");
    expect(r.policy.suggestedLabels ?? []).toEqual([]);
  });

  it("on a shareable item the agent's label is only a suggestion, so no new app can see it", () => {
    const r = addLabel("travel", "agent")(memory({ shareable: true }));
    expect(r.policy.labels).toEqual(["music"]);
    expect(r.policy.suggestedLabels).toEqual(["travel"]);
    // Suggesting twice doesn't duplicate.
    expect(addLabel("travel", "agent")(r).policy.suggestedLabels).toEqual([
      "travel",
    ]);
  });

  it("the person can label a shareable item directly", () => {
    const r = addLabel("travel", "user")(memory({ shareable: true }));
    expect(r.policy.labels).toEqual(["music", "travel"]);
    expect(labelSourceOf(r, "travel")).toBe("user");
  });

  it("accepting a suggestion makes it count, and pins it", () => {
    const suggested = addLabel("travel", "agent")(memory({ shareable: true }));
    const accepted = acceptSuggestedLabel("travel")(suggested);
    expect(accepted.policy.labels).toEqual(["music", "travel"]);
    expect(accepted.policy.suggestedLabels).toEqual([]);
    expect(labelSourceOf(accepted, "travel")).toBe("user");
    expect(removeLabel("travel", "agent")(accepted).policy.labels).toContain(
      "travel",
    );
    // Accepting something that wasn't suggested changes nothing.
    expect(acceptSuggestedLabel("food")(suggested)).toBe(suggested);
  });

  it("dismissing a suggestion drops it", () => {
    const suggested = addLabel("travel", "agent")(memory({ shareable: true }));
    const r = dismissSuggestedLabel("travel")(suggested);
    expect(r.policy.suggestedLabels).toEqual([]);
    expect(r.policy.labels).toEqual(["music"]);
  });

  it("the agent can't remove a label the person set", () => {
    const r = memory({ labelSources: { music: "user" } });
    expect(removeLabel("music", "agent")(r)).toBe(r);
    expect(removeLabel("music", "agent")(memory())).toEqual(memory()); // no source: the person's
  });

  it("the agent can remove its own or an imported label, even on a shareable item", () => {
    const r = memory({
      shareable: true,
      labels: ["music", "focus", "work"],
      labelSources: { music: "user", focus: "agent", work: "import" },
    });
    const less = removeLabel("work", "agent")(removeLabel("focus", "agent")(r));
    expect(less.policy.labels).toEqual(["music"]);
    expect(less.policy.labelSources).toEqual({ music: "user" });
  });

  it("the person can remove any label", () => {
    const r = memory({
      labels: ["music", "focus"],
      labelSources: { focus: "agent" },
    });
    expect(removeLabel("music", "user")(r).policy.labels).toEqual(["focus"]);
    expect(removeLabel("focus", "user")(r).policy.labelSources).toEqual({});
  });

  it("a tombstone keeps no labels or sources", () => {
    const r = tombstone(
      memory({ labelSources: { music: "user" }, suggestedLabels: ["travel"] }),
    );
    expect(r.policy.labels).toEqual([]);
    expect(r.policy.labelSources).toBeUndefined();
    expect(r.policy.suggestedLabels).toBeUndefined();
  });

  it("an edit to a tombstone is refused", () => {
    const dead = tombstone(memory());
    expect(bump(dead, addLabel("music", "user"))).toBe(dead);
  });
});

describe("label sources through the older memory shape", () => {
  it("a new memory records who labelled it", () => {
    expect(labelSourceOf(recordFromMemory(item()), "music")).toBe("user");
    expect(
      labelSourceOf(
        recordFromMemory(
          item({ source: "assistant-derived", confirmed: false }),
        ),
        "music",
      ),
    ).toBe("agent");
  });

  it("an edit that keeps the topic keeps who set it", () => {
    const agent = recordFromMemory(item({ source: "assistant-derived" }));
    const edited = recordFromMemory(item({ text: "Likes techno." }), agent);
    expect(labelSourceOf(edited, "music")).toBe("agent");
  });

  it("a changed topic is the person's; other labels keep their source; dropped ones lose theirs", () => {
    const existing = memory({
      labels: ["music", "focus"],
      labelSources: { music: "agent", focus: "agent" },
      suggestedLabels: ["travel"],
    });
    const r = recordFromMemory(item({ topic: "travel" }), existing);
    expect(r.policy.labels).toEqual(["travel", "focus"]);
    expect(r.policy.labelSources).toEqual({ travel: "user", focus: "agent" });
    // It's a label now, so no longer a suggestion.
    expect(r.policy.suggestedLabels).toEqual([]);
  });

  it("the agent's suggested memories are labelled by the agent", async () => {
    const store = await openStore();
    await store.addSuggestedMemory({
      id: "rec_s",
      topic: "music",
      text: "Likes vocals.",
      by: "assistant:mock",
    });
    const r = (await store.vault.get("rec_s"))!;
    expect(r.policy.labelSources).toEqual({ music: "agent" });
  });
});
