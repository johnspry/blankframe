# Research notes: profile portability and memory systems

**Date:** 2026-12-10
**Feeds:** [data-architecture.md](../data-architecture.md), Phase 1.

These notes are a snapshot. Every format below is a draft or a proposal, and several changed in the last month.

## 1. Is there a standard for moving a user's profile and memory between assistants?

**Not yet.** Several efforts are under way, and none has been widely adopted.

| Effort | Who | Status | What it covers |
|---|---|---|---|
| **Interoperable Context** | OpenAI, Microsoft, NVIDIA, Notion | A pledge (letter dated 7 Dec 2026). No spec. | Documents, instructions, skills and knowledge bases, building on MCP, AGENTS.md and Agent Skills. **Explicitly excludes** memories, conversation histories and personalization, which it expects to stay private to each platform. |
| **Open Memory Protocol (OMP)** | AI Disclosures Project, with IBM and Mozilla | Editors' draft v0.6.1 (25 Nov 2026), pre-1.0, no reference implementation yet | Memory objects, JSON Lines import and export bundles, tombstones, and a runtime API (create, recall, delete, forget). Memory only; transcripts are linked to, not included. |
| **MacPaw Portable Memory** | MacPaw Research | Format 1.2.0 (Dec 2026). Described by its authors as "an open format proposal". Python and Swift SDKs. | A `.mem` directory of JSONL files with many kinds of record (episode, entity, edge, fact, preference, core…), bi-temporal timestamps, tombstones and optional signing. |
| **Portable AI Memory (PAM)** | An independent author | v1.0 (Feb 2026) | One JSON file: an `owner` block, a `memories` array with a closed list of types, relations, and a normalised conversation schema. |
| **W3C AI Agent Memory Interoperability CG** | A W3C Community Group (not a W3C standard) | Charter v1.1 (Nov 2026) | Profiles and conformance tests for an individual IETF draft. Per-cell encryption and erasure by key destruction. |
| **Data Transfer Initiative (DTI)** | A nonprofit founded by Apple, Google and Meta | Principles, and an export pilot with Inflection's Pi | Mostly conversation history. DTI notes that memory the system *inferred* is the hard part to make portable. |

**Profile data specifically.** None of the efforts above defines a profile separately from memory. Two of them fold profile into memory: PAM has `identity` and `preference` memory types, and MacPaw has an always-injected `core` block. For the identity part, mature standards already exist:
- **OIDC standard claims.** BlankFrame already uses these for apps.
- **JSContact (RFC 9553).** The JSON successor to vCard.

**What this means for BlankFrame:**
- Don't adopt any of these formats yet.
- Keep OIDC claims for the profile.
- Shape the internal record so it maps cleanly onto the formats likely to win.
- Write converters later. A 2025 survey of compound AI systems observed that interoperability is converging "through translation and layering" rather than through one format.

## 2. How memory systems are built today

| System | Unit of memory | Who writes it | How change is handled | Retrieval |
|---|---|---|---|---|
| **Karpathy's LLM Wiki** (Apr 2026) | Markdown pages in three layers: immutable raw sources, LLM-written wiki pages, and a schema file (CLAUDE.md or AGENTS.md). `index.md` lists the pages; `log.md` is an append-only timeline. | The LLM does all the writing and filing; the human supplies sources and questions. | The LLM revises pages in place and notes contradictions. A periodic "lint" pass looks for stale claims, contradictions and orphan pages. | Read the index first, then the pages. Add search (e.g. qmd) once the index isn't enough. |
| **Claude memory tool** | Files under `/memories`, stored wherever the app chooses | The model, through view, create, edit, rename and delete calls | The model edits or deletes files | The model browses the directory |
| **ChatGPT memory** | Saved memories (separate from chats; deleting a chat doesn't delete them), plus things learned from chat history | The user and the model | The user reviews, corrects and deletes | Not documented |
| **Mem0** | Facts with embeddings (a graph is a paid add-on) | An extraction pipeline | Timestamps only; no validity windows | Vector similarity |
| **Zep / Graphiti** | A temporal knowledge graph: entities, edges and facts | An extraction pipeline | Every fact has a validity window; superseded facts are kept | Graph traversal and time-based queries |
| **Letta (MemGPT)** | A core block always in context, plus an archival store | The agent manages its own memory | The agent rewrites core memory | Paged in on demand |

Benchmark claims between these vendors conflict. Each company measures its own system, and no independent comparison exists, so we haven't used benchmarks to choose.

## 3. What's common, and what BlankFrame's envelope takes from it

| Need | OMP | MacPaw | PAM | BlankFrame envelope |
|---|---|---|---|---|
| Stable ID and revision | `identifier`, `rev` | ID with a kind prefix | `id`, `content_hash` | `id`, `rev` |
| Body type | `media_type`, `body` | the record kind | `type` (closed list), `content` | `kind`, `schema`, `mediaType`, `body` |
| Provenance | `provenance` | `claimClass`, `assertedBy` | `provenance` | `provenance.claim`, `by`, `sources` |
| Links | `links` (incl. links to transcripts) | edges, `evidenceEpisodeIDs` | `relations` (supersedes, contradicts…) | `links: { rel, to }[]` |
| Validity | `valid_from`, `valid_until` | `tValidFrom`, `tValidTo`, `supersededBy` | `status` (superseded, retracted…) | `validFrom`, `validUntil`, `supersedes` link |
| Deletion | tombstones with `reason` | `tombstones.jsonl`, never resurrected | retracted, never physically deleted | `deleted: { at, reason }` |
| Unknown fields | — | `ext` on every kind; unknown kinds round-trip | `metadata` | `ext`; unknown kinds kept |
| Privacy | — | `sensitivity`; visibility still being drafted | `access.visibility`, `exportable` | `policy` (shareable, confirmed, sensitivity, labels, expiresAt) |
| Derived data | not in core | `embeddings/` optional | `embedding_ref` | separate rebuildable store, not exported |

Two lessons apply directly:
1. **Every format puts provenance, links, validity and tombstones *around* the content, not inside it.** That's why BlankFrame can leave the body open.
2. **None of them has a strong consent model yet.** BlankFrame's `policy` block, which grants are enforced against, is ahead of the drafts. It should stay on the envelope and be mapped out on export.

## Sources

- Interoperable Context letter: https://interoperable-context.org/letter
- Open Memory Protocol: https://github.com/The-AI-Disclosures-Project/Open-Memory-Protocol
- MacPaw Portable Memory: https://github.com/MacPaw/portable-memory and https://research.macpaw.com/publications/portable-memory
- Portable AI Memory spec v1.0: https://portable-ai-memory.org/spec/v1.0/
- W3C AI Agent Memory Interoperability CG: https://www.w3.org/community/ai-agent-memory-interop/
- DTI on personal AI portability: https://dtinit.org/blog/2024/06/04/digging-in-personal-AI
- CDT on AI data portability: https://cdt.org/insights/ai-data-portability-that-preserves-privacy-is-possible-cdt-built-a-new-software-tool-to-prove-it/
- Karpathy, LLM Wiki: https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f
- Claude memory tool: https://platform.claude.com/docs/en/agents-and-tools/tool-use/memory-tool
- ChatGPT memory FAQ: https://help.openai.com/en/articles/8590148-memory-faq
- Memory framework comparisons (vendor-adjacent, directional): https://atlan.com/know/best-ai-agent-memory-frameworks-2026/ and https://codepointer.substack.com/p/agent-memory-systems-and-knowledge
- Compound AI systems survey: https://arxiv.org/pdf/2506.04565
- JSContact: RFC 9553
