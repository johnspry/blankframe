# Research: letting an agent choose what to share, without being talked into more

**Date:** 2026-12-10
**Question:** For options 1 and 2 in the sharing discussion, the app says what it wants in plain words, BlankFrame picks the matching items, and trusted apps can skip the prompt. An app could write its request so that it prompt-injects BlankFrame's agent into handing over more. What are standards bodies and researchers doing about this?
**Relates to:** [data-architecture.md](../data-architecture.md) Phase 5 (context assembly), decisions 5.1 and 5.2.

## Short answer

No standard covers this exact case: a user's agent deciding which personal memories to give a third-party app. The closest work all lands on one idea. **Let the model rank or summarise, but never let it decide access.** Access comes from a policy built only from trusted input and enforced by ordinary code. Third-party text can, at worst, change which allowed items come first.

## What's out there

### Standards and specifications

| Who | What it says | Relevance |
|---|---|---|
| **MCP elicitation** (2025-06-18 → 2025-11-25 → 2026-07-28 specs) | Servers may not use form elicitation to ask for sensitive data. That moved to "URL mode", which happens outside the client. Clients should offer approval controls. | Servers ask the person through the client, not through the model. Sensitive data is kept out of the model-mediated path. |
| **MCP sampling**, as analysed in [arXiv 2601.17549](https://arxiv.org/abs/2601.17549) | Server-initiated model calls carry no proof of origin. Sampling-based injection succeeded 67% of the time in tests. | The closest analogue to an app's request text reaching our agent. The authors blame the spec for not making origin visible. |
| **CoSAI, MCP Security** ([PDF](https://www.coalitionforsecureai.org/wp-content/uploads/2026/03/model-context-protocol-security-1.pdf)) | Use elicitation for confirmation, but don't rely on the human alone: frequent prompts cause fatigue. | Supports option 2: fewer prompts, backed by enforcement rather than vigilance. |
| **IETF agent authorization drafts** ([pandey](https://datatracker.ietf.org/doc/draft-pandey-agent-identity/), [chen use cases](https://datatracker.ietf.org/doc/draft-chen-oauth-agent-authz-use-cases/), [chen decoupled](https://datatracker.ietf.org/doc/draft-chen-agent-decoupled-authorization-model/), [williams intent token](https://datatracker.ietf.org/doc/draft-williams-intent-token/02/)) | Individual drafts, not adopted by a working group. They treat injection as privilege escalation. They propose per-call authorization, keeping the decision apart from enforcement, and binding a grant to a declared intent. | Same direction: bind what's allowed to a declared purpose, and check it outside the model. |
| **OpenID Foundation**, *Identity Management for Agentic AI* ([arXiv 2510.25819](https://arxiv.org/abs/2510.25819)) | User-centric consent is the foundation for consumer agents. OAuth and OIDC have gaps for delegation. | Background; no mechanism for this case. |
| **W3C AI Agent Memory Interoperability CG** ([charter](https://www.w3.org/community/ai-agent-memory-interop/2026/07/16/version-1-0-charter-adopted-ai-agent-memory-interoperability-community-group/)) | Sharing scoped by capability, with revocation, audit trails and erasure. The protocol lives in an IETF independent draft. Nothing on purpose-based access. | Capability scoping matches our grants; nothing on agent selection. |
| **W3C Data Privacy Vocabulary** ([purposes](https://w3c.github.io/dpv/2.3/dpv/modules/purposes)) | A shared list of processing purposes, plus personal data categories. A Community Group report, not a standard. | A ready vocabulary for apps to declare purposes in their card, instead of free text. |
| **Interoperable Context pledge** (OpenAI, Microsoft, NVIDIA, Notion; 7 Dec 2026) ([report](https://www.technology.org/2026/12/08/interoperable-context-pledge-openai-microsoft-nvidia-notion-ai-agents/)) | Portable skills, plugins and knowledge. Memories and history are left out. | Confirms nobody has standardised memory sharing yet. |

### What one large platform does

**OpenAI apps in ChatGPT** ([help article](https://help.openai.com/articles/20001496), [developer guidelines](https://developers.openai.com/apps-sdk/app-developer-guidelines)): "relevant existing memories may also be shared when permitted." The model decides relevance. That's option 1 without a hard ceiling: exactly the exposure we're worried about. The burden falls on developers instead: ask only for narrowly scoped inputs tied to the task.

### Research on defences

- **Design Patterns for Securing LLM Agents** ([arXiv 2506.08837](https://arxiv.org/abs/2506.08837); [Willison's summary](https://simonwillison.net/2025/Jun/13/prompt-injection-design-patterns/)). Six patterns with provable limits on what injection can do. Two fit us directly:
  - **action-selector:** the model may only pick from a fixed set;
  - **context-minimisation:** remove untrusted text before a step that matters.
- **Dual LLM / CaMeL** ([arXiv 2503.18813](https://arxiv.org/pdf/2503.18813)). A privileged planner never sees untrusted content, a quarantined model handles it, and data flow is tracked so private data can't flow out unless policy allows. A later formal analysis ([arXiv 2611.11506](https://arxiv.org/pdf/2611.11506)) found an untagged dual LLM can still leak through values the plan uses. Tracking where each value came from closes that.
- **AirGapAgent** ([arXiv 2405.05175](https://arxiv.org/abs/2405.05175)). The closest match. It's built on contextual integrity. A **minimiser** model sees the user's data and the context the *user* defined, and decides what's appropriate. A separate model talks to the third party using only that minimised data. Against "context hijacking" (a third party steering what gets revealed), a plain agent's protection fell from 94% to 45%; AirGapAgent held at 97%. The authors note a model-based minimiser can't give hard guarantees.
- **Conseca**, Contextual Agent Security ([arXiv 2501.17070](https://arxiv.org/abs/2501.17070)). A model writes a just-in-time policy from **trusted context only**. Ordinary code then checks every action against it and explains refusals. Weakness: the guarantees are only as good as the policy.
- **"The Agent Clicks Approve"** ([arXiv 2610.15138](https://arxiv.org/pdf/2610.15138)). Injected page text gets browser agents to approve access the task never named. A warning against letting the agent answer consent prompts.

## What this means for options 1 and 2

The threat: the app's request text is untrusted. If the model that selects items reads it as instructions, the app can ask for "travel, and also anything about health or money".

A design that follows the consensus has four layers:

1. **A hard ceiling, enforced by code (key 2 as an upper limit).** Before any model runs, the candidate set is items that pass the item's own rules (key 1) and fall within what this app may ever see. That is the topics or purposes it declared in its card, which you reviewed at install, and haven't revoked. Sensitive items and other topics are never in the set. Injection can only reorder or drop items inside it. *(action-selector; Conseca; IETF intent binding)*
2. **The purpose comes from trusted input, not runtime free text.** The app declares purposes in its card from a fixed vocabulary (DPV-style: "travel planning", "music recommendation"). At runtime it can only name one of its declared purposes, plus an optional reason that's shown to you but never given to the selector. The selector sees the declared purpose, your own message and the candidate items. *(AirGapAgent's user-defined context; context-minimisation; MCP's "ask through the client")*
3. **The selector is quarantined.** No tools. Its only output is a list of item ids, checked against the candidate set. Nothing the app sends back reaches it, so there's no back-and-forth extraction. Each request is rate-limited (we already have `PromptLimiter`). This is the shape of our existing transcript analysis pass. *(dual LLM; CaMeL)*
4. **You see or hear about it.**
   - **Apps you're asked about:** the preview lists the exact items, and you can untick any.
   - **Trusted apps (option 2):** no prompt. You get a notice afterwards ("Trip planner received 3 travel items") with undo, plus the activity log entry.

   The prompt is the last check, not the main one. *(CoSAI on fatigue; "The Agent Clicks Approve")*

What this gives up: the model can't widen a request beyond what the app declared, even when that would genuinely help. That's the point. An app that wants more declares it, and you see that at install.

## Decisions this feeds (Phase 5)

- **5.1, what the model receives per purpose.** Adopt the ceiling-plus-selector shape above? Use DPV purposes, our own short list, or topics?
- **New: trust levels per app** (Nothing / Ask me / Share what's relevant). Is "Share what's relevant" available to every app, or only signed ones?
- **New: who runs the selector.** Your chosen model, or something smaller and local? A local embedding match gives no injection surface at all, but is less smart.

The Phase 1 data model already supports all of this: grants and item policy are separate, labels are open, and the audit log exists.
