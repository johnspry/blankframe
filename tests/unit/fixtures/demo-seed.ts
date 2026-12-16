// Sample data for the "Your data" panel, in the Phase 1 shapes. It describes
// one person, Sam, who has used each demo app for a few weeks. Nothing here is
// read from or written to the real store yet.

import {
  SCHEMA,
  type Compartment,
  type InteractionEvent,
  type MessageRecord,
  type PreferenceBody,
  type ProfileBody,
  type TextBody,
  type ThreadRecord,
  type UserDataSnapshot,
  type VaultRecord,
} from "@/lib/data/records";

const AGENT = "assistant:mock:scripted";

/** Enough of an install for the sharing rules, which only count installed apps. */
const INSTALL: Compartment["install"] = {
  descriptor: {} as never,
  analysisEnabled: false,
  signature: { status: "unsigned" },
  installSubject: "sub-demo",
};

function base(id: string, createdAt: string, updatedAt = createdAt) {
  return { id, rev: 1, createdAt, updatedAt };
}

// ---- Interaction Log --------------------------------------------------------

const compartments: Compartment[] = [
  {
    ...base("cmp_7f3k2q", "2026-11-04T19:12:00Z"),
    appId: "http://localhost:4002",
    name: "Trip planner",
    installedAt: "2026-11-04T19:12:00Z",
    retention: { kind: "forever" },
    install: INSTALL,
  },
  {
    ...base("cmp_9m1x8d", "2026-11-12T22:40:00Z"),
    appId: "http://localhost:4004",
    name: "Night Deck",
    installedAt: "2026-11-12T22:40:00Z",
    retention: { kind: "days", days: 90 },
    install: INSTALL,
  },
  {
    ...base("cmp_2c6w5r", "2026-11-20T08:05:00Z"),
    appId: "http://localhost:4006",
    name: "Calendar",
    installedAt: "2026-11-20T08:05:00Z",
    retention: { kind: "forever" },
    install: INSTALL,
  },
  {
    ...base("cmp_4h8p1n", "2026-11-21T10:30:00Z"),
    appId: "http://localhost:4003",
    name: "Notes",
    installedAt: "2026-11-21T10:30:00Z",
    retention: { kind: "days", days: 30 },
    install: INSTALL,
  },
  {
    ...base("cmp_6t0v3b", "2026-12-01T17:00:00Z"),
    appId: "http://localhost:4001",
    name: "Echo",
    installedAt: "2026-12-01T17:00:00Z",
    retention: { kind: "off" },
    install: INSTALL,
  },
  {
    ...base("cmp_assistant", "2026-11-04T19:00:00Z"),
    appId: "assistant",
    name: "Your agent",
    installedAt: "2026-11-04T19:00:00Z",
    retention: { kind: "forever" },
  },
];

const threads: ThreadRecord[] = [];
const messages: MessageRecord[] = [];

function thread(
  compartment: string,
  id: string,
  title: string,
  at: string,
  lines: ["user" | "assistant", string][],
) {
  let t = Date.parse(at);
  threads.push({
    ...base(id, at, new Date(t + lines.length * 60_000).toISOString()),
    compartment,
    title,
  });
  lines.forEach(([role, text], i) => {
    const when = new Date(t).toISOString();
    messages.push({
      ...base(`${id}_m${i + 1}`, when),
      compartment,
      threadId: id,
      role,
      text,
      at: when,
    });
    t += 60_000;
  });
}

thread("cmp_7f3k2q", "thr_kyoto", "Kyoto in April", "2026-11-04T19:15:00Z", [
  [
    "user",
    "I want to go to Kyoto next April, ideally for the cherry blossom. About ten days.",
  ],
  [
    "assistant",
    "Early April is peak bloom most years. Want me to start with a rough itinerary?",
  ],
  ["user", "Yes. I'm vegetarian, so food suggestions need to work for that."],
  [
    "assistant",
    "Noted. Here's a ten-day outline with shojin ryori temples on days 2 and 6.",
  ],
  ["user", "Can we skip the long hikes? My knee doesn't love them."],
  [
    "assistant",
    "Sure, I've swapped the Fushimi Inari summit for the lower shrine paths.",
  ],
]);
thread("cmp_7f3k2q", "thr_lisbon", "Lisbon work trip", "2026-12-02T09:00:00Z", [
  [
    "user",
    "I'm in Lisbon from the 8th to the 20th for work. Somewhere quiet to stay near Príncipe Real?",
  ],
  [
    "assistant",
    "Three options within ten minutes' walk, all with desks in the room.",
  ],
]);
thread("cmp_9m1x8d", "thr_set", "Friday late set", "2026-11-28T23:10:00Z", [
  [
    "user",
    "Build me a late set. Deep house, around 122 BPM, nothing too vocal.",
  ],
  ["assistant", "Here's a 90-minute set that stays between 120 and 124 BPM."],
  ["user", "Perfect. Save the middle stretch as a crate."],
]);
thread(
  "cmp_2c6w5r",
  "thr_cal",
  "Block out the Kyoto dates",
  "2026-11-20T08:07:00Z",
  [
    ["user", "Block out 3 to 12 April as travel."],
    ["assistant", "Done. Ten days marked as travel."],
  ],
);
thread("cmp_4h8p1n", "thr_notes", "Packing list", "2026-11-21T10:31:00Z", [
  ["user", "Start a packing list for Kyoto."],
  ["assistant", 'Created "Kyoto packing" with eight starter items.'],
]);
thread(
  "cmp_assistant",
  "thr_agent",
  "With your agent",
  "2026-12-05T18:00:00Z",
  [
    ["user", "make the browser pink"],
    ["assistant", "Done. Your accent colour is now pink."],
    ["user", "how long have I spent in Night Deck this month?"],
    ["assistant", "About 4 hours 20 minutes, across 6 sessions."],
  ],
);

const events: InteractionEvent[] = [
  {
    id: "ev_1",
    kind: "grant",
    compartment: "cmp_7f3k2q",
    scope: "profile",
    grantedAt: "2026-11-04T19:12:00Z",
    duration: "until-revoked",
  },
  {
    id: "ev_2",
    kind: "grant",
    compartment: "cmp_7f3k2q",
    scope: "context.memory.read:travel",
    grantedAt: "2026-11-04T19:16:00Z",
    duration: "until-revoked",
  },
  {
    id: "ev_3",
    kind: "grant",
    compartment: "cmp_9m1x8d",
    scope: "context.memory.read:music",
    grantedAt: "2026-11-12T22:41:00Z",
    duration: "until-revoked",
  },
  {
    id: "ev_4",
    kind: "grant",
    compartment: "cmp_9m1x8d",
    scope: "audio.input",
    grantedAt: "2026-11-12T22:45:00Z",
    duration: "until-revoked",
  },
  {
    id: "ev_5",
    kind: "grant",
    compartment: "cmp_2c6w5r",
    scope: "profile",
    grantedAt: "2026-11-20T08:05:00Z",
    duration: "until-revoked",
  },
  {
    id: "ev_6",
    kind: "grant",
    compartment: "cmp_2c6w5r",
    scope: "handoff.receive",
    grantedAt: "2026-11-20T08:05:00Z",
    duration: "until-revoked",
  },
  {
    id: "ev_7",
    kind: "grant",
    compartment: "cmp_4h8p1n",
    scope: "context.preferences.read",
    grantedAt: "2026-11-21T10:30:00Z",
    duration: "until-revoked",
  },

  {
    id: "ev_10",
    kind: "audit",
    compartment: "cmp_7f3k2q",
    at: "2026-11-04T19:12:00Z",
    action: "install",
  },
  {
    id: "ev_11",
    kind: "audit",
    compartment: "cmp_7f3k2q",
    at: "2026-11-04T19:16:00Z",
    action: "context-delivery",
    scope: "context.memory.read:travel",
    detail: "2 items",
  },
  {
    id: "ev_12",
    kind: "audit",
    compartment: "cmp_7f3k2q",
    at: "2026-12-02T09:00:00Z",
    action: "context-delivery",
    scope: "profile",
    detail: "name, locale, time zone",
  },
  {
    id: "ev_13",
    kind: "audit",
    compartment: "cmp_7f3k2q",
    at: "2026-11-20T08:06:00Z",
    action: "handoff",
    detail: "Kyoto itinerary sent to Calendar",
  },
  {
    id: "ev_14",
    kind: "audit",
    compartment: "cmp_9m1x8d",
    at: "2026-11-12T22:40:00Z",
    action: "install",
  },
  {
    id: "ev_15",
    kind: "audit",
    compartment: "cmp_9m1x8d",
    at: "2026-11-28T23:10:00Z",
    action: "audio-start",
  },
  {
    id: "ev_16",
    kind: "audit",
    compartment: "cmp_9m1x8d",
    at: "2026-11-29T00:42:00Z",
    action: "audio-stop",
  },
  {
    id: "ev_17",
    kind: "audit",
    compartment: "cmp_9m1x8d",
    at: "2026-11-28T23:10:00Z",
    action: "context-delivery",
    scope: "context.memory.read:music",
    detail: "1 item",
  },
  {
    id: "ev_18",
    kind: "audit",
    compartment: "cmp_9m1x8d",
    at: "2026-11-30T21:00:00Z",
    action: "deny",
    scope: "device.location",
  },
  {
    id: "ev_19",
    kind: "audit",
    compartment: "cmp_2c6w5r",
    at: "2026-11-20T08:05:00Z",
    action: "install",
  },
  {
    id: "ev_20",
    kind: "audit",
    compartment: "cmp_4h8p1n",
    at: "2026-11-21T10:30:00Z",
    action: "install",
  },
  {
    id: "ev_21",
    kind: "audit",
    compartment: "cmp_6t0v3b",
    at: "2026-12-01T17:00:00Z",
    action: "install",
  },
  {
    id: "ev_22",
    kind: "audit",
    compartment: "cmp_assistant",
    at: "2026-12-06T03:00:00Z",
    action: "analysis",
    detail: "Read Trip planner and Night Deck; suggested 2 memories",
  },

  {
    id: "ev_30",
    kind: "usage",
    compartment: "cmp_7f3k2q",
    start: "2026-11-04T19:12:00Z",
    end: "2026-11-04T19:58:00Z",
  },
  {
    id: "ev_31",
    kind: "usage",
    compartment: "cmp_7f3k2q",
    start: "2026-12-02T09:00:00Z",
    end: "2026-12-02T09:22:00Z",
  },
  {
    id: "ev_32",
    kind: "usage",
    compartment: "cmp_9m1x8d",
    start: "2026-11-28T23:05:00Z",
    end: "2026-11-29T00:45:00Z",
  },
  {
    id: "ev_33",
    kind: "usage",
    compartment: "cmp_9m1x8d",
    start: "2026-12-05T22:30:00Z",
    end: "2026-12-06T01:10:00Z",
  },
  {
    id: "ev_34",
    kind: "usage",
    compartment: "cmp_2c6w5r",
    start: "2026-11-20T08:05:00Z",
    end: "2026-11-20T08:12:00Z",
  },
  {
    id: "ev_35",
    kind: "usage",
    compartment: "cmp_4h8p1n",
    start: "2026-11-21T10:30:00Z",
    end: "2026-11-21T10:41:00Z",
  },
  {
    id: "ev_36",
    kind: "usage",
    compartment: "cmp_6t0v3b",
    start: "2026-12-01T17:00:00Z",
    end: "2026-12-01T17:04:00Z",
  },
];

// ---- Profile Vault ----------------------------------------------------------

const userSaid = (at: string) => ({ claim: "asserted", by: "user", at });
const policy = (
  labels: string[],
  shareable: boolean,
  extra: Partial<VaultRecord["policy"]> = {},
) => ({
  shareable,
  confirmed: true,
  sensitivity: "normal" as const,
  labels,
  ...extra,
});

const profile: VaultRecord<ProfileBody> = {
  ...base("rec_profile", "2026-11-04T19:00:00Z", "2026-11-04T19:03:00Z"),
  kind: "profile",
  schema: SCHEMA.profile,
  mediaType: "application/json",
  body: {
    name: "Sam",
    pronouns: "they/them",
    locale: "en-GB",
    zoneinfo: "Europe/London",
  },
  policy: policy(["profile"], true),
  provenance: userSaid("2026-11-04T19:03:00Z"),
};

function pref(
  id: string,
  group: string,
  text: string,
  shareable: boolean,
  at: string,
): VaultRecord<PreferenceBody> {
  return {
    ...base(id, at),
    kind: "preference",
    schema: SCHEMA.preference,
    mediaType: "text/plain",
    body: { group, text },
    policy: policy([group], shareable),
    provenance: userSaid(at),
  };
}

function memory(
  id: string,
  text: string,
  at: string,
  opts: {
    labels: string[];
    shareable?: boolean;
    inferred?: {
      sources: { compartment: string; threadId: string; messageId?: string }[];
    };
    confirmed?: boolean;
    sensitive?: boolean;
    expiresAt?: string;
  },
): VaultRecord<TextBody> {
  return {
    ...base(id, at),
    kind: "memory",
    schema: SCHEMA.memoryNote,
    mediaType: "text/plain",
    body: { text },
    policy: policy(opts.labels, opts.shareable ?? false, {
      confirmed: opts.confirmed ?? true,
      sensitivity: opts.sensitive ? "sensitive" : "normal",
      expiresAt: opts.expiresAt,
    }),
    provenance: opts.inferred
      ? { claim: "inferred", by: AGENT, at, sources: opts.inferred.sources }
      : userSaid(at),
  };
}

const vaultRecords: VaultRecord[] = [
  profile,
  pref(
    "rec_pref_short",
    "communication",
    "Prefers short, direct answers.",
    true,
    "2026-11-04T19:05:00Z",
  ),
  pref(
    "rec_pref_spelling",
    "communication",
    "Uses British English spelling.",
    true,
    "2026-11-04T19:05:30Z",
  ),
  pref(
    "rec_pref_text",
    "accessibility",
    "Likes larger text in the evening.",
    false,
    "2026-11-10T21:00:00Z",
  ),

  memory(
    "rec_mem_house",
    "Prefers deep house around 122 BPM for late-night sets.",
    "2026-11-12T22:50:00Z",
    { labels: ["music"], shareable: true },
  ),
  memory("rec_mem_veg", "Is vegetarian.", "2026-11-06T12:00:00Z", {
    labels: ["food", "travel"],
    shareable: true,
    inferred: {
      sources: [
        {
          compartment: "cmp_7f3k2q",
          threadId: "thr_kyoto",
          messageId: "thr_kyoto_m3",
        },
      ],
    },
  }),
  memory(
    "rec_mem_japan",
    "Plans a trip to Japan most springs.",
    "2026-11-08T10:00:00Z",
    {
      labels: ["travel"],
      shareable: true,
      inferred: {
        sources: [{ compartment: "cmp_7f3k2q", threadId: "thr_kyoto" }],
      },
    },
  ),
  memory(
    "rec_mem_knee",
    "Has a sore knee and avoids long hikes.",
    "2026-11-06T12:01:00Z",
    {
      labels: ["health"],
      sensitive: true,
      inferred: {
        sources: [
          {
            compartment: "cmp_7f3k2q",
            threadId: "thr_kyoto",
            messageId: "thr_kyoto_m5",
          },
        ],
      },
    },
  ),
  memory(
    "rec_mem_lisbon",
    "Is staying in Lisbon for work until 20 December.",
    "2026-12-02T09:05:00Z",
    {
      labels: ["travel"],
      expiresAt: "2026-12-21T12:00:00Z",
    },
  ),
  memory(
    "rec_mem_mornings",
    "Does focused work best before 11am.",
    "2026-11-15T08:00:00Z",
    { labels: ["work"] },
  ),

  // Suggestions from the last analysis run, waiting for Sam to confirm.
  memory(
    "rec_mem_vocals",
    "Prefers instrumental tracks to vocal ones.",
    "2026-12-06T03:00:00Z",
    {
      labels: ["music"],
      confirmed: false,
      inferred: {
        sources: [
          {
            compartment: "cmp_9m1x8d",
            threadId: "thr_set",
            messageId: "thr_set_m1",
          },
        ],
      },
    },
  ),
  memory(
    "rec_mem_desk",
    "Wants a desk in the room when travelling for work.",
    "2026-12-06T03:00:00Z",
    {
      labels: ["travel", "work"],
      confirmed: false,
      inferred: {
        sources: [{ compartment: "cmp_7f3k2q", threadId: "thr_lisbon" }],
      },
    },
  ),
];

/** A fresh copy every time, so "Reset sample data" really resets. */
export function demoSnapshot(): UserDataSnapshot {
  return structuredClone({
    vault: { records: vaultRecords },
    log: { compartments, threads, messages, events },
  });
}
