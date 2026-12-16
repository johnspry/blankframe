# Recommendation: how apps get your data

**Status:** recommendation, for Phase 5 of [data-architecture.md](data-architecture.md). The two Phase 1 changes it asked for are done (see the end).
**Date:** 2026-12-10
**Background:** [research/agent-mediated-sharing.md](research/agent-mediated-sharing.md) covers standards, platforms and defences against prompt injection.

## In one paragraph

BlankFrame's agent keeps your memories sorted into a fixed set of everyday **buckets** (music, travel, health…), in the background, where no app can influence it. You switch each bucket on or off for apps once, instead of item by item. Apps declare up front which buckets they may ever ask for. You set one **trust level** per app: Nothing, Ask me, or Share what's relevant. When an app asks, ordinary code works out what may go, from the item's own rules, the app's declared buckets and your trust level. AI is used to organise and to trim, never to decide access. You either see the exact items first or are told afterwards, with undo.

## The principles

1. **Two keys.** An item reaches an app only if the item may be shared (it's shareable, confirmed, not sensitive, not expired) and the app holds permission for its bucket. This is how Phase 1 already works.
2. **The model organises; code decides.** No model's output is ever an access decision. At most, a model chooses among items that code has already allowed.
3. **Privacy only ratchets one way on its own.** The agent may make things *more* private without asking (remove a bucket, mark something sensitive). Anything that makes an item visible to *more* apps waits for you.
4. **You always know.** Before sharing, you see the exact items, or afterwards you're told what went, with undo. Every delivery is in the app's activity log.
5. **Apps say what they want up front.** An app can only ever ask for buckets it declared in its card, which you saw at install.

## How it works

### 1. Buckets

- **A short BlankFrame list** of everyday buckets: music, travel, food, health, money, work, family, home… Each is mapped to a category in W3C's Data Privacy Vocabulary where one exists, so it lines up with an open taxonomy.
- **The list is closed.** A new bucket comes with a BlankFrame release, not from a model or an app. That makes the list a contract: an app asking for `travel` gets travel.
- **Grants stay at bucket level.** There's no parent "interests" grant that covers music, and no "all memories" grant.
- **Sensitive is a separate axis,** not a bucket. Health and money buckets lean sensitive by default, but any item in any bucket can be sensitive.

### 2. The agent sorts, in the background

- **When:** whenever a memory is added or edited, plus a periodic re-check. Never as part of an app's request.
- **How:** each item on its own, against the closed list. The sorter has no tools, and its output is parsed strictly. Text inside one item (possibly influenced by an app, through transcript analysis) therefore can't affect any other item's bucket.
- **What a sort may do on its own:**
  - **Private items:** add or remove buckets freely.
  - **Shareable items:** only remove a bucket. Adding one becomes a suggestion in About you, the same rule as suggested memories today.
  - **Sensitivity:** mark an item sensitive (when confident). Removing "sensitive" is yours.
  - **Your own buckets:** pinned. The agent never changes a bucket you set.
- **Confidence:** the sorter acts only above a threshold. Below it, the item stays where it is, and may appear as a suggestion.
- **Which model:**
  - **Default: a small embedding model on your device.** It follows no instructions, keeps everything local, and gives scores we can threshold.
  - **Optional, your choice:** a stronger classifier for unclear items, for example a selection-only model like Jev. It's only acceptable if it runs locally, or if you opt in to items leaving the device for sorting.

### 3. One trust level per app

| Level | What happens when the app asks | Default for |
|---|---|---|
| **Nothing** | Refused, without bothering you. | Apps you haven't let near your data |
| **Ask me** | One dialog listing the exact items that would go, which you can untick. "Allow once" or "Always". | New apps |
| **Share what's relevant** | No prompt. Items go, and you get a notice ("Trip planner received 3 travel items") with undo. | Only when you choose it |

A trust level never widens beyond the app's declared buckets. "Share what's relevant" for a music app means relevant music items, nothing else.

### 4. Delivery: what happens when an app asks

1. **The app names a bucket it declared,** optionally with a short reason. The reason is shown to you, but never given to a model.
2. **Code builds the ceiling.** Items in that bucket that pass their own rules (shareable, confirmed, not sensitive, not expired, not deleted). If the app's trust level is Nothing, or the bucket wasn't declared, this is empty.
3. **Optionally, a model trims it.** For data minimisation: "this app only needs 3 of your 40 travel items". It's quarantined:
   - It sees the declared purpose, your own current message and the ceiling items.
   - It never sees the app's text.
   - Its only output is item ids, checked against the ceiling.
   - It's rate-limited per app.
4. **You see it or hear about it,** according to the trust level.
5. **It's logged.** Each delivery is audited with the record ids sent, never the text.

### What an injection could do at each step

| Step | What an app controls | Worst case |
|---|---|---|
| Sorting | Text of memories suggested from its conversations | Its own planted text lands in a bucket it chose. It gets back what it wrote. |
| Request | Which declared bucket; the reason text | Asks for a bucket you already allowed. The reason is only shown to you. |
| Ceiling | Nothing | n/a: it's code |
| Trimming | Nothing (it never sees app text) | Can't add anything outside the ceiling |
| Your decision | The timing of the request | Asks often: the rate limit and "Not now" apply, as today |

### 5. One switch per topic, not per item

> **Not built yet.** The app still has one "Apps can ask for this" switch per item. This section is the decided design for the next step.

**Today (Phase 1)** each memory has its own "Apps can ask for this" switch. With dozens of memories that's a chore, and the switch people need is really "may apps ask about my travel?".

**Proposed:** the switch moves to the topic, and the item keeps an exception.

- **In Your data, each bucket has one switch:** "Apps can ask about your travel". It's off by default, and it applies to every app; which apps actually get anything is still up to each app's permission.
- **Each item can still opt out:** "Keep this one private". New and confirmed items follow their topic unless you've opted them out.
- **The two keys don't change.** Key 1 becomes "the item's topic is switched on, and the item isn't opted out", plus the existing rules (confirmed, not sensitive, not expired, not deleted). Key 2 is still the app's permission for that bucket.
- **An item in several topics** goes to an app through a topic only if that topic is on and the app holds it. Music being on doesn't send a travel-and-music item to a travel app while travel is off.
- **Sensitive still wins.** A sensitive item never goes, whatever its topic's switch says. Health and money can be switched on, but most of what's in them is likely to be sensitive.

**Turning a topic on** shows what it would open up first: "14 travel items. Apps you've allowed to ask about travel could get these", with the list and an opt-out on each.

**Keeping privacy one-way (principle 3).** A topic switch makes the agent's sorting matter more: moving an item into a topic that's on would share it. So:

- **The agent adding a topic that's switched on is a suggestion,** not a change, whatever the item's current state. It's the same rule as `policy.suggestedLabels` today, widened from "the item is shareable" to "the topic is on".
- **The agent removing a topic, or opting an item out,** still happens on its own, since that only makes things more private.
- **Confirming a suggested memory** shows which switched-on topics it will join.

**Storage.** No envelope change:

- Each topic's switch is a vault record: `kind: "sharing"`, `schema: "bf.sharing.topic/0"`, `body: { topic, appsCanAsk }`. The envelope's `kind` is already an open set.
- The item's `policy.shareable` keeps its meaning as the item's own key: `false` is "Keep this one private". New items get `true`.
- **Migration:** a topic starts switched on if at least one confirmed item in it is shareable today. Items that are private today stay `false`, so they become opt-outs. Exactly the same items go to exactly the same apps as before.

**When an app asks about a topic that's off** (decided, 5.6b), the prompt offers to switch it on:

- **It's a separate tick, and it starts unticked.** "Also let apps ask about your travel". Allowing the app without ticking it gives the app the permission, but nothing goes until the topic is on.
- **Ticking it shows what it opens up,** the same list as turning the topic on in Your data, with an opt-out on each item. The prompt makes clear the switch is for every app you've allowed to ask about travel, not just this one.
- **Only for declared buckets, and only at "Ask me".** An undeclared scope, or an app at trust level Nothing, is still refused without a prompt. At "Share what's relevant", a topic that's off sends nothing and doesn't prompt: the notice says so instead.
- **The agent can't tick it.** As with every consent prompt, only you can.
- **Rate limits and "Not now" apply** as for any other request, so an app can't keep asking to get a topic switched on.

**What changes on the docs page.** Step 1 of the "How sharing works" diagram becomes the topic switch ("Apps can ask about your travel") instead of the item switch, once this is built.

## What we're deliberately not doing

- **Free-text requests read by a model.** This is the injection path everyone warns about.
- **Letting the agent answer consent prompts.** Research shows injected text gets agents to approve access the task never named.
- **A consent prompt per memory or per topic.** It produces fatigue, so people tap "Always" and the protection becomes theatre.
- **Model-chosen relevance with no ceiling.** OpenAI's approach ("relevant existing memories may be shared").
- **Broad or hierarchical memory grants.**

## Decisions this asks for

| # | Decision | Recommendation |
|---|---|---|
| 5.1 | What the model receives, per purpose | Unchanged for the assistant and analysis. For apps, the ceiling above, with optional quarantined trimming. |
| 5.2 | Who marks memories as sensitive | **Revised:** the agent marks items sensitive on its own when confident (the safe direction). Only you can unmark. |
| 5.3 | Per-app trust levels | Nothing / Ask me / Share what's relevant, defaulting to Ask me. |
| 5.4 | The bucket list | A short BlankFrame list, mapped to the Data Privacy Vocabulary, closed, changed only by release. |
| 5.5 | Which model sorts | A local embedding model by default, with an optional stronger classifier by your choice. |
| 5.6 | Where the "apps can ask" switch lives | One switch per bucket, off by default, with a per-item "Keep this one private" exception (§5). |
| 5.6b | An app asks about a topic that's off | **Decided (2026-12-16):** the prompt offers to switch the topic on, as a separate tick that starts unticked and shows what it opens up. Only for declared buckets at "Ask me" (§5). |

## Changes made now (Phase 1, done 2026-12-10)

1. **Who set each label is recorded.** `policy.labelSources` maps each label to `"user"`, `"agent"` or `"import"`; a label with no entry counts as the person's, and is pinned. `policy.suggestedLabels` holds the agent's proposals for items that are already shareable; they don't count for sharing until accepted. The rules (`addLabel`, `removeLabel`, `acceptSuggestedLabel`, `dismissSuggestedLabel`) are in `lib/data/ops.ts`. Nothing sorts yet, so there's no UI for suggested labels.
2. **Declared scopes are enforced.** `bf/context/request`, and the agent asking on an app's behalf, refuse any scope the app's card doesn't cover, without prompting. Delivery drops granted scopes the card doesn't declare.

Everything else is Phase 5 and needs no storage change: grants and item rules are already separate, labels are open, and the audit log exists.
