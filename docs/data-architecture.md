# BlankFrame: User Data Architecture (Proposal 0.8)

**Status:** worked through one phase at a time. **Phases 1, 2 and 3 are built** (0.7); Phases 4–6 are proposals. Phase 4 was rewritten in 0.8: BlankFrame's servers hold none of your data.
**Date:** 2026-12-10
**Relates to:** spec §3.2 (local-first), §7.5 (transcripts), §10 (User Context), §11 (grants and audit), §12.6 (Memory), §13 (user-owned data).

## How to read this

The work is split into six phases. Each phase:
- builds something that can be shipped and tested on its own;
- asks only the decisions that phase needs;
- lists what it **keeps open on purpose**, so a later decision doesn't force earlier work to be redone.

The phases are ordered by what each decision *locks in*. Decisions that shape the data come first, because everything else is built on them. Decisions about copies elsewhere come late, because nothing earlier depends on them.

## Where your data lives

> Your data resides solely on your device. BlankFrame does not store it in the cloud, and it does not exist on external servers. Of course, data is sent to apps that you use, and the frame's agent that you choose to use, but you are in control of that.

This is the rule the rest of the design serves (decided 2026-12-18). A copy exists somewhere else only if the person makes one, such as an export file.

## What people can count on

These are the promises the design has to keep, in the words a person would use. Each phase from 3 onwards is checked against them. They come before the technical decisions: if a decision makes one of these harder to keep or to explain, the decision is wrong.

1. **My data is on my device, and it's encrypted.**
2. **Removing an app removes everything the frame kept about it,** including its conversations.
3. **What I've learned about myself stays.** Memories and preferences that came from using an app stay in my profile after I remove the app.
4. **I can bring my profile to my other devices,** through a place I choose.
5. **It just works.** No passwords to manage, no unlocking every time, nothing technical to understand.

How the phases keep them:

| Promise | Kept by |
|---|---|
| 1. On my device, encrypted | Phase 1 (local-first), Phase 3 (encryption on the device) |
| 2. Removing an app removes its data | Phase 1 (one compartment per install, deleted with the app). Destroying the app's key (Phase 3) makes removal final for copies held elsewhere (Phase 4b) and once unlocking needs a passkey (Phase 6) |
| 3. What I've learned stays | Phase 1: memories live in the vault, not the app's compartment; their link back becomes "From a deleted conversation" |
| 4. My profile comes with me | Today: export and import a file (Phase 2). Phase 4b: a locked copy in a place the person chooses; Phase 6: passkeys unlock it on a new device |
| 5. It just works | Phase 3: stays unlocked on the device (3.2); Phase 6: passkeys, which already sync through Apple or Google, instead of passwords |

**"On my device" and "on my other devices" together.** BlankFrame runs no storage and no sync service. To reach another device, the person moves a file, or (Phase 4b) points BlankFrame at storage they already have, where it keeps a locked copy. The default is nowhere: everything stays on the one device.

**Words to use in the product.** "Stored on this device, encrypted." "When you remove an app, its history is gone for good." "BlankFrame doesn't store your data." Not a general "secure" or "encrypted" badge that suggests more than this.

## Decision log

Answers are recorded here as each decision is made.

| # | Phase | Decision | Status |
|---|---|---|---|
| 1.1 | Two domains | Where the boundary items go | **Decided:** assistant chat, installed apps and grants go in the Interaction Log |
| 1.2 | Two domains | What a compartment is | **Decided:** one per install |
| 1.3 | Two domains | Does the audit trail survive app removal? | **Decided:** no, deleted with the app |
| 1.4 | Two domains | What lives on the record envelope | **Decided:** the proposed envelope |
| 2.1 | Export | Plain or encrypted by default | **Decided:** per export. Profile plain, with sensitive items left out unless ticked; history has encryption pre-ticked |
| 2.2 | Export | How much to trust imported items | **Decided:** everything comes in private; one unticked tick at import keeps the file's sharing settings |
| 2.3 | Export | What the history export includes | **Decided:** messages and threads only; a transparency report (grants, audit) comes later as its own export |
| 3.1 | Encryption | Encrypt on the device at all? | **Decided:** yes, for promise 1 and as groundwork for the locked copy and passkeys |
| 3.2 | Encryption | Stay unlocked by default? | **Decided:** yes, with a device key; "lock when I close BlankFrame" comes with passkeys in Phase 6 |
| 3.3 | Encryption | What stays readable without the key | **Decided:** only a keyed hash of the id, the domain, compartment and revision; lookups are done in memory after unlocking |
| 4.1 | On your device | Do BlankFrame's servers ever hold your data, even locked? | **Decided:** no |
| 4.2 | Your copy | What goes into a copy by default | Open, **direction:** About you (profile, preferences, memories) |
| 4.3 | Your copy | Restore only, or several devices in use at once | Open |
| 4.4 | On your device | Sign tokens for apps on the device | Open, recommendation: yes |
| 4.5 | Your copy | Which places can be chosen first | Open |
| 5.1 | Context | What the model receives, per purpose | Open, recommendation in [sharing-model.md](sharing-model.md) |
| 5.2 | Context | Who marks memories as sensitive | Open, recommendation revised in [sharing-model.md](sharing-model.md) |
| 5.3 | Context | Per-app trust levels | Open, recommendation in [sharing-model.md](sharing-model.md) |
| 5.4 | Context | The bucket list apps can ask for | Open, recommendation in [sharing-model.md](sharing-model.md) |
| 5.5 | Context | Which model sorts memories into buckets | Open, recommendation in [sharing-model.md](sharing-model.md) |
| 5.6 | Context | One "apps can ask" switch per topic instead of per item | Open, recommendation in [sharing-model.md](sharing-model.md) |
| 5.6b | Context | An app asks about a topic that's switched off | **Decided:** the prompt offers to switch it on, as a separate unticked tick ([sharing-model.md](sharing-model.md)) |
| 6.1 | Passkeys | What to do without passkey PRF | Open |
| 6.2 | Passkeys | Recovery key: required or optional | Open |

## Already settled

These come from the spec or from the original request. They aren't up for decision in this doc.

- **Profile and history are separate domains.** Personal profile data is kept apart from chat history and interaction data.
- **Local-first.** Data lives on the device. The device holds the main copy (§3.2).
- **Apps never write to User Context.** Apps get only what the user grants (§10).
- **Memory from transcripts.** Transcript analysis has no tools, and derived memories stay private until the user confirms them (§12.6).
- **No real AI calls yet.** The model stays mocked (`lib/host/model/mock.ts`) through every phase.
- **BlankFrame config and settings are out of scope.** They stay where they are today, until a config domain is designed.
- **Memory structure and generation are decided later.** Phase 1 must not lock them in.

---

## Phase 1: Two domains (data model)

**Goal.** Split today's single IndexedDB database into a **Profile Vault** and an **Interaction Log**. Phase 1 fixes the *container* every record lives in, and deliberately leaves the shape of memories open. No encryption and no server yet.

**Why first.** Everything else reads and writes these records: exports, encryption, copies elsewhere and context assembly. Changing the container later means migrating every one of them. Changing what's *inside* it shouldn't need a migration.

### Design principle: fix the envelope, leave the body open

How memories are generated and structured will be decided later. The approaches in use today differ widely (details and sources in [research/memory-and-portability.md](research/memory-and-portability.md)):

| Approach | Example | What one memory is |
|---|---|---|
| Flat facts | ChatGPT saved memories; BlankFrame today | A short text statement |
| Wiki maintained by an LLM | Karpathy's "LLM Wiki" | A markdown page with links, plus an index and a log |
| Files the model manages | Claude memory tool | Files in a `/memories` directory |
| Temporal knowledge graph | Zep/Graphiti; MacPaw Portable Memory | Entities, edges and facts with "valid from/until" |
| Tiered memory | Letta | A core block always in context, plus an archival store |

They differ in the **body** of a memory. The draft interchange formats (OMP, MacPaw Portable Memory, PAM) all have the same things *around* the body:
- a stable ID, a revision number and timestamps;
- provenance: where the memory came from;
- typed links between items;
- a way to say a fact stopped being true;
- tombstones, so deleted items can't come back.

Phase 1 fixes those shared parts as an **envelope**. The body is an opaque, typed payload that belongs to whichever memory system wrote it.

```ts
interface VaultRecord {
  // Identity and sync
  id: string;               // ULID, made on the device
  rev: number;              // goes up on every edit
  createdAt: string;
  updatedAt: string;

  // What the body is
  kind: string;             // open set: "profile" | "preference" | "memory" now; "page", "entity", "edge"… later
  schema: string;           // versioned body schema, e.g. "bf.memory.note/0"
  mediaType: string;        // "text/plain" | "text/markdown" | "application/json"
  body: unknown;            // owned by whatever memory system wrote it

  // Policy: the frame enforces this without reading the body
  policy: {
    shareable: boolean;
    confirmed: boolean;     // derived items stay private until confirmed (§12.6)
    sensitivity: "normal" | "sensitive";   // sensitive: never shared with apps
    labels: string[];       // what grants match on; replaces today's single `topic`
    labelSources?: Record<string, "user" | "agent" | "import">;  // who set each label; absent = "user" (pinned)
    suggestedLabels?: string[];  // agent's proposals for shareable items; don't count until accepted
    expiresAt?: string;
  };

  // Where it came from
  provenance: {
    claim: "asserted" | "observed" | "inferred" | "imported";   // open set
    by: string;             // "user", "assistant:<model>", "import:<file>"
    at: string;
    sources?: { compartment: string; threadId?: string; messageId?: string }[];  // points into the Interaction Log
  };

  // How it relates to other records
  links?: { rel: string; to: string }[];   // open vocabulary: supersedes, derived-from, mentions, contradicts, part-of
  validFrom?: string;
  validUntil?: string;

  ext?: Record<string, unknown>;           // unknown fields, kept unchanged on every round trip
  deleted?: { at: string; reason: "user" | "retention" | "import" | "error" };  // tombstone: body wiped
}
```

**Why privacy fields are on the envelope.**
- Today, grants such as `context.memory.read:<topic>` match on a memory's topic.
- If memories later become wiki pages or graph edges, the frame still has to decide what an app may see, without parsing every possible memory schema.
- With `policy` on the envelope, the privacy rules in spec §10 and §12.6 work whatever memory structure is chosen later.

**Derived data isn't part of the vault.** These are all rebuilt from vault records:
- embeddings;
- search indexes;
- a wiki's index and log pages;
- summaries and "core memory" blocks.

They go in a separate store that can be rebuilt, and they're left out of exports by default. Switching memory system later means rebuilding derived data, not migrating the vault.

**The profile doesn't need a new format.**
- The profile record's body uses the OIDC standard claims that apps already receive (`name`, `locale`, `zoneinfo`…).
- JSContact (RFC 9553) can be added as an export mapping if a contact-card form is needed.
- A free-text "about me" or standing instructions are simply `preference` records.
- No standard covers profile and memory together yet. The industry pledge announced on 7 December 2026 explicitly leaves memories and history out.

**Today's data fits without change of meaning.** A current memory item becomes:
- `kind: "memory"`, `schema: "bf.memory.note/0"`, `mediaType: "application/json"` (the default);
- `body: { text }`;
- `policy.labels: [topic]`.

### Built (2026-12-10)

Phase 1 is in the code. The **Your data** panel (menu → "See and manage your data") reads and changes the real stores.

| Part | Where |
|---|---|
| Record types | `lib/data/records.ts` |
| Rules: edits, tombstones, compartment removal, who can see what | `lib/data/ops.ts`, shared by the stores and the panel |
| Profile Vault store | `lib/data/vault-store.ts` |
| Interaction Log store | `lib/data/history-store.ts` |
| Old shapes ↔ records | `lib/data/legacy.ts` |
| Facade and migration | `lib/host/store.ts` |
| Panel state | `lib/data/panel-store.ts` |
| Tests | `tests/unit/phase1-store.test.ts`, `tests/e2e/data-panel.spec.ts` |

How it came out, where it differs from the plan below or adds to it:
- **Database names.** `blankframe-vault` and `blankframe-history`. The old `blankframe` database stays, with only its key/value store (settings, account). The profile moved from there into the vault.
- **No derived store yet.** Nothing is derived today, so it isn't created.
- **The migration** runs once, on first open, from the v1 database. It copies everything, then empties the old stores. Ids come from the old ones, so a migration cut short can run again without duplicates.
- **Ids sort by time.** Messages and events get ids that sort in the order they were written, so an index scan returns them in order.
- **Sensitive and expired items** never reach an app. The facade reports a sensitive item as private and leaves out expired ones, so the existing context code enforces both without changing.
- **Kinds and schemas this version doesn't know** are stored and returned unchanged, but not shown as memories. An old-style edit to a record merges into it, so sensitivity, sources and `ext` survive.
- **Removing an app and keeping its history** marks the compartment as removed and drops its permissions. Adding the app again starts a new compartment, and the old conversations read as another app's.
- **In the panel,** removing an installed app's history removes the app too. Turning a permission off goes through the same path as the rest of BlankFrame, so it's audited.
- **Suggested memories** record where they came from: `provenance.sources` names the compartment.
- **Both keys, everywhere.** An item reaches an app only if the app holds a matching grant and the record itself may be shared (shareable, confirmed, not sensitive, not expired, not deleted). That includes the profile, and every label on a memory. The panel's "Shared with…" uses the same rule, counts only installed apps and unexpired grants, and has tests that it matches what's delivered (`tests/unit/sharing.test.ts`).
- **Tombstones are final.** A write over a deleted id is ignored, whether it comes from a stale copy, a re-run seed or the assistant.
- **Threads belong to one compartment.** An app can't write to, or read, another app's thread, the agent's (`thr_assistant`, reserved even before it exists), or one from an earlier install. Voice transcripts get a thread too.
- **Nothing is written for an app that isn't installed.** Late conversation or usage writes after removal are dropped. A compartment opened before install (a refused request) is emptied when the app is installed, so no permission carries over.
- **"Don't save" covers thread titles and state, and the agent's conversation.** Updates that only refresh an app's card can't change its saving setting. "Keep N days" is applied at start-up, every 10 minutes, and before transcript analysis.
- **Who set each label** is recorded (`policy.labelSources`). The person's labels are pinned; the agent may remove only its own or imported ones. On an item that's already shareable, a label from the agent goes to `policy.suggestedLabels` and doesn't count until the person accepts it. Nothing in the agent adds labels yet; this is so the envelope is ready before export (Phase 2). Rules in `lib/data/ops.ts`, tests in `tests/unit/labels.test.ts`. See [sharing-model.md](sharing-model.md).
- **Apps can only ask for scopes they declared.** `bf/context/request` (and the agent's "share with this app") refuses a scope not covered by the app's card, without a prompt and without counting it as the person's refusal. Delivery also drops granted scopes the card doesn't declare, and nothing is delivered to an app that isn't installed.
- **One-time grants** are used up by an app's pull (`bf/context/get`) as well as by an agent run.
- **Not atomic across databases.** A change that touches both the vault and the log is two transactions. Nothing today needs both at once.

### What gets built

- **Two databases.**
  - `blankframe-vault` holds vault records: profile, preferences and memories.
  - `blankframe-history` holds compartments, threads, messages and events.
  - A third, rebuildable store holds derived data. It's empty for now.
- **The envelope above** for vault records. History records get the same identity, sync and tombstone fields.
- **Compartments.** All history belongs to a compartment: one for each installed app, plus one for the BlankFrame assistant.
- **Migration.** Data moves from the old `blankframe` database into the new ones.
- **The rest of the app doesn't change.** `HostStore` keeps its method names, so `host.ts` and the relay don't change. Underneath, it's a facade over a `VaultStore` and a `HistoryStore`.

### Decisions

**1.1 Where the boundary items go.**
BlankFrame config and settings are **out of scope** for this doc. They stay in today's unencrypted `kv` store, untouched, until a config domain is designed. Three items remain:

| Item | Proposed | Alternative |
|---|---|---|
| Assistant conversation | Interaction Log (its own compartment) | Vault, as "the assistant's knowledge" |
| Installed apps list | Interaction Log (it's the compartment list) | The future config domain |
| Grants | Interaction Log, per compartment | The future config domain |

- **Decided (2026-12-10): as proposed.**
- **Recommendation: as proposed.** The installed apps list and grants say *what you use*, which is behavioural. That makes them history, not settings.
- **What the alternative changes:** if the config domain later wants them, they move as whole compartment records. Nothing in the vault changes.
- **Locks in:** which export file each item lands in, and which key encrypts it.

**1.2 What a compartment is.**

| Option | Behaviour |
|---|---|
| **Per install** (recommended) | Reinstalling an app starts a new, empty compartment. |
| Per app origin | Reinstalling picks up the old history again. |
| Per thread | Finest deletion; many more keys to manage later. |

- **Decided (2026-12-10): per install.**
- **Recommendation: per install.** It makes "remove app and history" final, and it matches what users expect from uninstalling.
- **Locks in:** the unit of deletion, and later the unit of crypto-shredding (Phase 3) and of backup (Phase 4b).

**1.3 Does the audit trail survive app removal?**

| Option | Behaviour |
|---|---|
| **No** (recommended) | Audit lives in the app's compartment and goes with it. |
| Minimal tombstone | Same, but the assistant compartment keeps one line: "app X removed on date Y". |
| Yes | Audit lives in a separate compartment that's never removed. |

- **Decided (2026-12-10): no.**
- **Recommendation: no.** Otherwise the audit log becomes a permanent record of every app you've ever used.
- **Locks in:** which compartment audit events are written to.

**1.4 What lives on the envelope.**

| Option | Trade-off |
|---|---|
| **The envelope above** (recommended) | Policy, provenance, links and validity on the envelope; the body is free. Modelled on what the draft formats share, so adapters to them are straightforward. |
| Minimal envelope (`id`, `rev`, `kind`, `body`) | Most flexible, but the frame would have to understand every memory schema to enforce privacy. |
| Adopt one draft format's record as-is (OMP or MacPaw) | Interoperable on day one, but all of them are pre-1.0 and still making breaking changes. |

- **Decided (2026-12-10): the envelope above.**
- **Locks in:** the fields every record has forever. Adding a field later is cheap. Moving a field between envelope and body is not.

### Kept open on purpose

- **How memories are generated and structured.** This is a new `kind` or `schema` in the body. No migration is needed.
- **How memories are retrieved.** Embeddings, search and core blocks are derived data and can be rebuilt.
- **Overwrite or supersede.** Phase 1 edits records in place (`rev` goes up), which keeps less data the user has changed. A later memory system can keep history by writing a new record with a `supersedes` link.
- **The label vocabulary.** It can grow with the memory design. Grants match on labels.
- **Adapters to OMP, MacPaw Portable Memory or PAM.** These belong to Phase 2 or later, once one of them settles.
- **Sync fields.** `rev` and tombstones are included whether or not a server is ever added (4.1).
- **Retention.** Retention is a field on each compartment, so its default can be set later.

**Done when:**
- the migration runs; ✅ unit-tested from a v1 database;
- every existing unit and end-to-end test passes; ✅
- removing an app with "delete history" removes exactly one compartment; ✅
- a record with an unknown `kind`, `schema` and `ext` fields survives migration, export and import unchanged. ✅ for storage and edits; export and import are Phase 2.

---

## Phase 2: Export and import

**Goal.** The user can download their profile and their history as separate files, and import a profile into another BlankFrame. This needs no backend and no key hierarchy.

**Why second.** It makes the data portable straight away. It also tests the Phase 1 model: if a record is awkward to export, its shape is wrong, and it's cheap to fix now.

### What gets built

- **`bf-profile/1`.** JSON holding vault records (envelope and body), with derived data left out. Provenance `sources` are stripped, since they point into this install's history.
- **A Markdown view of the profile,** for pasting into another AI assistant. It's made on the device and copied to the clipboard.
- **`bf-history/1`.** NDJSON, one file per compartment, filtered by app and date range. (Built as one app per download: see Built, below.)
- **Optional passphrase encryption.** Compact JWE (`PBES2-HS512+A256KW` / `A256GCM`) using `jose`, which is already installed. It doesn't depend on Phase 3's keys.
- **A "Your data" section in the sidebar** for export and import. (Built as a place in the Your data panel: see Built, below.)

### Decisions

**2.1 Plain or encrypted by default.** **Decided (2026-12-17): it depends on the export.**
- **Profile: plain JSON by default.** The point of a profile export is that the person can read it and take it anywhere. Items marked `sensitive` are left out unless the person ticks "Include sensitive items".
- **History: encryption is pre-ticked,** and the person can untick it. History holds full conversations, which is far more than a profile, and an export usually ends up in a Downloads folder that's synced to a cloud drive.
- A forgotten passphrase can't be recovered, and the export screen says so.
- The Markdown view of the profile is always plain: it's made to be pasted.
- Considered: plain for everything with encryption one tick away (the earlier recommendation), and encrypted for everything.

**2.2 How much to trust imported items.** **Decided (2026-12-17): everything comes in private, and the person can choose to keep the file's settings.**

| Option | Behaviour |
|---|---|
| **Private by default, one tick to keep the file's settings** (decided) | Every imported item comes in not shareable. The import screen says how many items the file marks as shareable, with an unticked "Keep their sharing settings". If it's ticked, `user-stated` items keep their flags and every `assistant-derived` item still comes back unconfirmed. |
| Imported derived items come in unconfirmed (the earlier recommendation) | Shareable flags on `user-stated` items are kept. Every `assistant-derived` item comes back unconfirmed. |
| Everything comes in private | All imported items must be reviewed before any app sees them. |
| Trust the file | Flags are imported as they are. |

**Why the earlier recommendation changed.** Whether an item is user-stated is itself read from the file (`provenance.claim`). A file can be edited by hand, or made by someone else entirely, so a forged file could mark every item as user-stated and keep every sharing flag. The person is there at the moment of import, so that's where they decide, with the same separate unticked tick as decision 5.6b. Moving one's own profile between browsers costs one tick; a file can't grant itself sharing rights.

In every case:
- imported items keep the file's `provenance.claim`, so the agent's suggestions still read as suggestions, and get `by: "import:<file name>"`;
- labels they bring are recorded as `labelSources: "import"`, so they aren't pinned;
- an item this device already has keeps this device's sharing. The file's copy replaces its content only if it's newer: more edits (`rev`) wins, and with as many edits, the later `updatedAt`. A label the file adds to an item that's shared here waits in `suggestedLabels`;
- a tombstone in the vault is never brought back.

**2.3 What the history export includes.** **Decided (2026-12-17): messages and threads only.**
- Usage, audit and grants are left out. A **transparency report** (what each app was granted and what it received) comes later as its own export.
- Phase 2 only imports profiles, so the history export is for the person's own archive. Adding record types to `bf-history/1` later doesn't break files that already exist; taking them out would.
- **Profile and history are never bundled together.**

### Built (2026-12-17)

Phase 2 is in the code. In the **Your data** panel, **Take it with you** downloads the profile or one app's conversations, copies the profile as text, and brings a profile in.

| Part | Where |
|---|---|
| Formats, import rules, encryption | `lib/data/portable.ts` (pure functions over a snapshot) |
| Writing an import | `VaultStore.putIfNewer`, `HostStore.importRecords`, `importProfile` in `lib/data/panel-store.ts` |
| Screens | `components/frame/data/portable-pages.tsx` |
| Tests | `tests/unit/portable.test.ts`, `tests/e2e/portable.spec.ts` |

How it came out, where it differs from the plan above or adds to it:
- **History is one app per file, one file per download.** Browsers block a page from downloading several files at once, and a zip would need a new dependency.
- **The export lives in the Your data panel,** as a third place beside About you and Your activity, not as its own section in the sidebar. The sidebar's Your data button already opens the panel.
- **Imported items keep their claim.** The plan said `claim: "imported"`; keeping the file's claim means an agent suggestion still reads as one everywhere else in BlankFrame. Where it came from is in `provenance.by`.
- **Newer means more edits first, then the later time.** A fresh install's untouched sample record is always "later" than an export made before it, so time alone would ignore the person's edits.
- **An import is written only if nothing changed meanwhile.** If an item was edited while the review screen was open, that item is skipped and the person is told.
- **Passphrases:** at least 8 characters, typed twice, with 600,000 PBKDF2 iterations (jose's default of 2,048 is too low for a passphrase). Reading a file that asks for more than twice that is refused.
- **The Markdown view** has only what the person confirmed, and leaves out bodies this version doesn't know.
- **File names:** `blankframe-profile-<date>.json` (or `.jwe`), and `blankframe-conversations-<app>-<date>.ndjson` (or `.jwe`).

### Kept open on purpose

- **Format versions.** Both formats are versioned (`/1`), so Phase 5 fields can be added without breaking files that already exist.
- **Adapters to emerging standards.** Converters to OMP bundles, MacPaw `.mem` directories or PAM files can be added beside `bf-profile/1` once one of them settles. The envelope maps onto all three (see the research notes).

**Done when:**
- a profile export from one browser profile imports into a fresh one; ✅ `tests/e2e/portable.spec.ts`
- an encrypted export opens only with the passphrase. ✅ `tests/e2e/portable.spec.ts`, `tests/unit/portable.test.ts`
- a file that marks items shareable imports them private unless the person ticks "Keep their sharing settings". ✅ `tests/unit/portable.test.ts`

---

## Phase 3: Encryption on the device

**Goal.** Data at rest in IndexedDB is encrypted. Removing an app destroys its key. Unlocking is mocked behind an `UnlockProvider` interface.

**Why third.** It changes how records are *stored*, not what they *are*. Phases 1 and 2 don't change.

### What gets built

Everything uses WebCrypto, so no new crypto dependency is needed.

```
       unlock methods: passkey PRF (mocked) · recovery key · device key
                  each one wraps the same Root Key
                               │
                    Root Key (256-bit, random)
               HKDF ┌──────────┴──────────┐ HKDF
                    ▼                     ▼
              Vault Key            History Root Key
              seals vault                 │ wraps
              records                     ▼
                              Compartment Key, one per compartment
                              (random, so destroying it is final)
```

- **Separate keys per domain.** The Vault Key never decrypts history, and the history keys never decrypt the vault.
- **Records sealed one at a time.** Each record is AES-GCM encrypted on its own, and its domain, compartment, id and rev are bound into the encryption. That stops records being swapped between compartments or rolled back.
- **Padding.** Records are padded to size buckets (256 B, 1 KB, 4 KB…), so their length doesn't show.
- **Lock and unlock.** Decrypted records exist only in memory while BlankFrame is unlocked.
- **Crypto-shredding.** Removing an app destroys its compartment key. On this device, while it stays unlocked, that's no stronger than deleting (see 3.1).

### Decisions

**3.1 Encrypt on the device at all?** **Decided (2026-12-17): yes.**

Why:
- **It keeps promise 1.** Data at rest is encrypted, like a phone's built-in encryption: it protects what's stored, not someone using the computer while it's unlocked.
- **It's the groundwork for promise 4.** Records are already sealed the way a locked copy would hold them, so Phase 4b needs no re-encryption, and the key hierarchy is ready for passkeys (Phase 6).
- **It makes removal final where it can be.** Removing an app destroys its compartment key. That makes the app's data unreadable in copies held elsewhere (a locked copy and its backups, Phase 4b), and on this device once unlocking needs a passkey (Phase 6).

**What destroying the key doesn't add on this device, yet (corrected 2026-12-17).** An earlier version of this section said that once the key is destroyed, leftovers on disk can never be read. With stay-unlocked (3.2) that isn't so. The app's wrapped key lingers on disk the same way its data does, and the device key that unwraps it stays in the profile folder. Someone with the raw disk could recover a removed app's leftovers, exactly as with plain deletion. Promise 2 is kept by deletion (Phase 1): BlankFrame, and the person, can't get the history back.

What it doesn't protect against, for the record:
- **Malicious script running in the frame itself.** The defence there is a strict content security policy on the host.
- **A copy of the browser profile, while the device key unlocks automatically (3.2).** The browser keeps that key in the same profile folder as the data, so a full copy of the folder can read it. A stolen, locked device is already covered by the operating system's disk encryption. This narrows once a person chooses to lock with a passkey (Phase 6).

The product says only what's true: "Stored on this device, encrypted. When you remove an app, its history is gone for good."

Considered: skipping it now and encrypting only a locked copy in Phase 4. Simpler, but "stored on this device, encrypted" wouldn't be true, and Phase 4 would have to build the key hierarchy anyway.

**3.2 Stay unlocked by default?** **Decided (2026-12-17): yes.**

| Option | Behaviour |
|---|---|
| **Stay unlocked on this device** (decided) | A non-extractable device key unlocks automatically, the way signing in to a computer unlocks its disk. |
| Lock every session | Safer, and people would turn encryption off rather than unlock constantly (promise 5). |

- **"Lock when I close BlankFrame" comes in Phase 6,** with passkeys. Locking only means something with a real way to unlock, and then unlocking is a fingerprint, not a chore.
- Phase 3 builds the `UnlockProvider` interface, the device key, and a mock unlock method for tests.

**3.3 What stays readable without the key.** **Decided (2026-12-17): as little as possible.**

To find a record, storage needs a few fields outside the encryption. Anything left readable shows to anyone with the files.
- **Readable:** a keyed hash of the record's id, its domain (vault or history, from which database it's in), its compartment, and its revision. These are what a lookup needs, and they're bound into each record's encryption, so records can't be swapped between compartments or rolled back.
- **Why a hash of the id, not the id (found while building).** Some ids give content away: a permission's id holds its scope (`grant:<compartment>:context.memory.read:music`), and sample records have ids like `mem_health_1`. The row key is an HMAC of the store and id, under a key derived from the Root Key, so lookups still work and nothing shows.
- **Sealed:** everything else, including the record's kind, its timestamps and its labels.
- **Lookups** (by kind, by thread, by date) are built in memory after unlocking. The data is small, so this is cheap.
- **The cost:** a little work at startup, and retention clean-up waits until BlankFrame is unlocked, which with 3.2 is nearly always.

Nobody using BlankFrame sees this choice, so it takes the safest option.

### Kept open on purpose

- **Copy-ready format.** Records are sealed in exactly the format a copy elsewhere would hold, so making one needs no re-encryption.
- **Unlock methods.** The hierarchy doesn't care which unlock method is used, so 6.1 can add or change methods without touching data.

### Built (2026-12-17)

Phase 3 is in the code. Nothing looks different, apart from Your data saying "Two separate things, both stored on this device, encrypted."

| Part | Where |
|---|---|
| Key hierarchy, unlock methods (device key, mock) | `lib/crypto/keys.ts` |
| Sealing, padding, row keys | `lib/crypto/seal.ts` |
| One store of sealed rows | `lib/crypto/table.ts` |
| One writer at a time, across tabs | `lib/crypto/exclusive.ts` |
| Sealed vault and history stores (same functions as Phase 1) | `lib/data/vault-store.ts`, `lib/data/history-store.ts` |
| Unlocking at start, `lock()` and `unlock()` | `lib/host/store.ts` |
| Tests | `tests/unit/phase3-crypto.test.ts`; every Phase 1 and 2 test runs unchanged on the sealed stores |

How it came out, where it differs from the plan above or adds to it:
- **The Root Key is random bytes, encrypted with AES-GCM by each unlock method,** and imported as a non-extractable HKDF key the moment it's opened. Four keys come from it: the Vault Key, a vault id key, the History Root Key (AES-KW, wraps compartment keys) and a history id key.
- **Where keys live.** The device key and the wrapped Root Key are in the `keys` store of the small `blankframe` database (now v3). Each compartment's wrapped key is in the history database's `keys` store, so removing the compartment deletes its rows and its key in one transaction.
- **A method that isn't set up can't start over.** Unlocking with a method that has no wrapped Root Key, on a device that already has one, fails instead of making a new, empty profile.
- **Changes run one at a time under a Web Lock** shared by every tab. IndexedDB ends a transaction as soon as it waits on WebCrypto, so read-decrypt-change-encrypt-write can't be one transaction. Reads don't take the lock, so every tab still sees the same data.
- **Rows that don't open are skipped,** not errors: a removed app's lingering rows, or a damaged one. Being locked is still an error.
- **Sealed values are JSON.** Every record was already plain data.
- **The migration** renames Phase 1's stores to `plain` / `plain_*` when the databases go to v2, seals everything on first open, then empties them. Records of a compartment that no longer existed are left behind, since they couldn't be seen.
- **Two end-to-end tests typed into an app the instant "Add app" was clicked,** before it opened. Sealing made installing slightly slower (about 80 ms in the browser), enough to lose that race; the tests now wait for the app to open, as a person would.

**Done when:**
- with the mock unlock method, the data is unreadable without unlocking; ✅ `tests/unit/phase3-crypto.test.ts` (locked, wrong method, and raw rows hold no content, app names or telling ids)
- removing an app makes its records undecryptable even if their bytes remain. ✅ `tests/unit/phase3-crypto.test.ts` (the rows are put back after removal and don't open)

---

## Phase 4a: Nothing about you on BlankFrame's servers

**Goal.** BlankFrame's server delivers the web app and learns as little as possible about who uses it, and how.

**Why fourth.** Profile, preferences and history already stay on the device. What's left is what the server learns by helping.

### What the server sees today (checked 2026-12-18)

| Request | What it carries | What it reveals |
|---|---|---|
| Loading the web app | IP address | That someone uses BlankFrame |
| `POST /api/oidc/token`, before talking to an app, then about every 10 minutes of use | The app's address, identity scopes, and the mock account id or a per-install id | Which apps a person uses, and when |
| `GET /api/inspect`, when an app is added | The address of the app's page | Which apps a person adds |

No profile, preferences, memories or conversations are sent. The token route would accept profile claims, but the frame sends none. Nothing is stored by these routes, though a hosting provider may keep request logs.

### What gets built

- **Tokens signed on the device.** Each install has its own key, and apps verify tokens without asking BlankFrame's server. Self-Issued OpenID Provider (SIOPv2) is the standard to check first. This changes how apps verify tokens, so the developer guide, spec §10.1 and the examples change with it.
- **Install checks that don't name the app to the server,** or, where a web app can't read another site's headers itself, a plain statement that the server is asked.
- **Remove what invites server-side data:** the token route, the unused claims it accepts, and the opt-in model proxy in spec §3.2.

### The limit of a web app

Whoever serves the web app could ship a version that reads everything once it's unlocked. Encryption doesn't prevent that. Narrowing it means an installable app with pinned releases that can be checked, self-hosting, and in time a desktop app. That's recorded here and not part of Phase 4a.

**Done when:** an end-to-end test adds and uses each demo app, and no request to BlankFrame's server names it (or the exception is documented).

---

## Phase 4b: A copy in a place you choose

**Goal.** A person can bring About you to another device through storage they control. BlankFrame runs none of it.

| The person chooses | What happens |
|---|---|
| Nowhere (default) | Everything stays on this device |
| A file | Export and import (built, Phase 2) |
| Their own storage | A locked copy in a synced folder or cloud drive they already have |
| A server they or their business run | A locked copy there |

Records are already sealed one at a time (Phase 3), so the copy needs no re-encryption. BlankFrame needs no account for this.

### Decisions

**4.2 What goes into a copy.** **Direction: About you.** Conversations stay on their device unless the person turns them on, app by app.

**4.3 Restore only, or several devices.** Taking the highest `rev` per record is enough for restoring, but silently drops one of two edits made apart. Decide which the promise means before building.

**4.5 Which places first.** Browsers differ: not all can write to a folder, and each cloud drive needs its own connector. Check this before promising any.

### Also to settle

- **The key on a new device.** Passkeys and the recovery key are Phase 6. A copy is only as private as the way its key travels, so the recovery key probably moves into 4b.
- **What doesn't travel.** Apps and permissions are part of activity, so they stay behind. Memories whose source isn't on the new device shouldn't be labelled as from a deleted conversation.
- **Old copies.** Encryption stops the storage reading or relabelling records, not holding one back or returning an earlier one.

**Done when:** a fresh browser profile, given only the chosen place and the recovery key, restores About you.

---

## Phase 5: Context assembly and the model

**Goal.** Everything that leaves the device on the user's behalf, to an app or to a model, goes through one function and is audited.

**Why fifth.** It decides what *flows*, using the fields reserved in Phase 1. It doesn't change storage.

**How apps get your data** (buckets, trust levels, and keeping AI out of access decisions) is recommended in [sharing-model.md](sharing-model.md). It adds decisions 5.3–5.6 and revises 5.2.

### What gets built

- **One function for everything that leaves the device:**

  ```ts
  assembleContext({
    recipient: { kind: "app", appId } | { kind: "model", modelId, purpose: "assistant" | "app-session" | "analysis" },
    scopes: string[],
  }) → { entries, auditId }
  ```

  It generalises today's `buildContextEntries()` in `lib/bf/context.ts`.
- **An audit entry for every call.** It names the recipient and the record IDs sent, never the text. The user can then ask the assistant "what did my model see about me this week?", and it answers from the audit log.
- **A hash chain on the audit log,** so tampering is detectable.

### Decisions

**5.1 What the model receives, per purpose.**

| Purpose | Proposed |
|---|---|
| BlankFrame assistant | Private memories too, but only topics relevant to the request. Not the whole vault. |
| Frame-hosted app session | Only what that app has been granted. Same as today. For apps, see the ceiling and optional trimming in [sharing-model.md](sharing-model.md). |
| Transcript analysis | Only the transcript being analysed. No vault records. |

**5.2 Who marks memories as sensitive.**
- **Recommendation:** analysis suggests "sensitive" for categories such as health, finances and relationships, and the user confirms it. The user can also mark or unmark any item by hand.
- **Alternative:** the user marks sensitivity by hand only.
- **Revised recommendation** ([sharing-model.md](sharing-model.md)): the agent marks items sensitive on its own when confident, since that only makes things more private. Only the user can unmark.

**5.3–5.6** (trust levels, bucket list, sorting model, per-topic switch): see [sharing-model.md](sharing-model.md).

**Done when:** every context delivery in the end-to-end tests produces an audit entry, and sensitive items never reach an app.

---

## Phase 6: Real passkeys and recovery

**Goal.** Replace the mock unlock method with WebAuthn PRF, and add a recovery key.

**Why last.** It only adds unlock methods. Phase 3 made the key hierarchy independent of how it's unlocked.

### Decisions

**6.1 What to do without passkey PRF** (older browsers, some password managers).

| Option | Trade-off |
|---|---|
| **Passphrase fallback** (recommended) | Works everywhere. It's only as strong as the passphrase; PBKDF2 is built in, Argon2 needs a WASM library. |
| Device key only | No cross-device restore on that browser. |
| Require a supported browser | Simplest. Excludes some users. |

**6.2 Recovery key: required or optional.**
- If every passkey and the recovery key are lost, the data can't be recovered, and BlankFrame can't help.
- **Recommendation:** require the user to save the recovery key when setting up a copy elsewhere (4b). Make it optional for local-only use.

**Done when:**
- a real passkey unlocks the vault in Chromium;
- the recovery key restores it on a device with no passkey.

---

## Appendix: impact on existing code

| File | Phase | Change |
|---|---|---|
| `lib/host/store.ts` | 1 ✅ | A facade over `VaultStore` and `HistoryStore`, with the migration |
| `lib/bf/context.ts` | 5 | Unchanged in Phase 1: the facade already hides sensitive and expired items. Phase 5 reads records directly. |
| `lib/host/analysis.ts` | 1 ✅ | Candidates say which app they came from; the host writes `provenance` |
| `lib/host/grants.ts` | 5 | Unchanged in Phase 1: grants became compartment events behind the facade. Audit gets the hash chain in Phase 5. |
| `lib/data/portable.ts` (new) | 2 ✅ | `bf-profile/1`, `bf-history/1`, the import rules and passphrase encryption |
| `components/frame/data/portable-pages.tsx` (new) | 2 ✅ | Take it with you: download, copy as text, bring in |
| `components/frame/sidebar.tsx` | 1 ✅ | A "Your data" section |
| `lib/crypto/` (new) | 3 ✅ | Key hierarchy, sealing, padding, row keys, the cross-tab write lock |
| `lib/data/vault-store.ts`, `lib/data/history-store.ts` | 3 ✅ | Sealed rows, same functions |
| `lib/host/store.ts` | 3 ✅ | Unlocks at start; `lock()` and `unlock()`. App removal destroys the key in `HistoryStore.removeCompartment` |
| `lib/host/host.ts` | 6 | Lock and unlock in the interface, with passkeys |
| `app/api/oidc/*`, `lib/server/oidc.ts` | 4a | Removed once tokens are signed on the device |
| `lib/data/` (new storage adapters) | 4b | The places a copy can go |
| `docs/blankframe-spec.md` | 4a, 4b | §1.3, §3.2, §10.1 and §13 |
