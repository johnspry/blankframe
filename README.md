# BlankFrame

**One AI interface, any service.** BlankFrame is an open source idea for how
people could use AI services: one frame that's yours (your memory, your context,
your agent on the model you choose), and a blank inside it that each service
fills however it likes, from a plain chat to its whole interface. It's built on
emerging open standards: MCP, MCP Apps, A2UI, AG-UI, A2A and OpenID Connect.

> **Status: proof of concept.** This repository exists to test the idea and to
> gather feedback. The demo runs on pretend services and a rule-based stand-in
> for your AI model. Nothing here is ready for real apps or real data, and
> there's no live BlankFrame to publish an app to.

**See it:** [blankframe-demo.fly.dev](https://blankframe-demo.fly.dev) has the
overview, the [live demo](https://blankframe-demo.fly.dev/demo) and the
[docs](https://blankframe-demo.fly.dev/docs). Or run it yourself below.

## What works today

All of it runs against pretend services, in your browser:

- **Add a service by its address,** see what it asks for, and untick what you
  don't want to give.
- **One input bar** for every service and for your own agent. The frame works
  out which of you a message is for.
- **Services at three levels:** a plain chat, a chat with their own cards and
  widgets, or their whole interface. Voice too.
- **Share by topic, when asked,** seeing exactly what would be sent.
- **Your data,** stored on your device and encrypted, kept apart from each
  service's history. Look through it, change it, download it, or bring a profile
  in from another BlankFrame.

Not built yet: a real AI model, passkeys, getting your profile onto another
device without a file, and publishing the SDK. Suggesting memories from
conversations is written but nothing in the interface starts it. The
[data architecture](docs/data-architecture.md) sets out what comes next.

## What we'd love your thoughts on

- Does the split make sense: the person owns the frame, the service owns the blank?
- Would you build a service for it? What would stop you?
- The sharing model: one switch per topic, plus a prompt when an app asks
  ([docs/sharing-model.md](docs/sharing-model.md)).
- How the frame decides whether a message is for it or for the service.
- Anything in the [spec](docs/blankframe-spec.md) that seems wrong, risky or missing.

Start a thread in [Discussions](../../discussions), or open an issue. See
[CONTRIBUTING.md](CONTRIBUTING.md) for how to help.

## Run it

You'll need Node.js 22 or later.

```bash
npm install
```

```bash
npm run dev:all
```

Open http://localhost:3000 for the landing page, or http://localhost:3000/demo
for the frame itself. The icon at the top left opens the menu, where you can
**Sign in** (a practice account). Click the input box to add a demo service and
see what to try. Amber labels explain what you're looking at, and the **Demo**
switch at the top right turns them off.

`dev:all` runs BlankFrame (Next.js, :3000), the pretend services (:4001–:4006)
and the docs examples (:5101–:5104) together. To run them separately, use
`npm run dev`, `npm run mocks` and `npm run examples`. No API keys are needed.

## Test it

```bash
npm test
```

```bash
npm run test:e2e
```

Unit tests use Vitest. The end-to-end flows use Playwright and start the
servers themselves (or reuse running ones). Run `npx playwright install`
once for the browsers, or set `PW_CHROME_CHANNEL=chrome` to use an installed
Chrome for the Chromium project.

## Docs

- **On the site, at `/docs`:** the **For humans**
  tab explains what BlankFrame is and why, with the technical detail in
  collapsible sections. The **For AI** tab
  (`/docs/ai`) has a prompt to paste into any AI,
  plus read-only endpoints (`/llms.txt`, `/llms-full.txt`, `/api/docs`) and an
  MCP server at `/api/mcp`.
  How-to guides walk through four runnable examples in [`examples/`](examples) (start them
  with `npm run examples`). The code on those pages is read from the example
  files, and `tests/e2e/examples.spec.ts` runs each guide's steps.
- [Developer guide](docs/developer-guide.md): the complete reference for
  building apps for BlankFrame.
- [`@blankframe/sdk`](packages/sdk/README.md) and
  [`@blankframe/blocks`](packages/blocks/README.md): the page-side SDK and
  web components.
- [Spec](docs/blankframe-spec.md): the design, and the reasons behind it.
- [Data architecture](docs/data-architecture.md): how your data is stored,
  encrypted and moved, phase by phase, with each decision recorded.
- [Sharing model](docs/sharing-model.md): the proposal for how apps get your
  data.
- [Standards versions](docs/standards-versions.md): exact versions and wire
  details of each standard used.

## Layout

| Path | What |
|---|---|
| `app/` | The Next.js host. `page.tsx` is the landing page and `demo/page.tsx` renders the frame; `api/oidc/*` is the mock identity provider; `api/inspect` reads an app's CSP at install. |
| `app/docs/`, `components/docs/` | The in-app docs. `components/docs/ai-brief.ts` is the hand-written AI brief: update it along with the developer guide. |
| `app/api/docs/`, `app/api/mcp/`, `app/llms.txt/`, `app/llms-full.txt/` | Read-only docs endpoints for AIs. They serve only files under `docs/`, `examples/`, `mocks/`, `packages/sdk/` and `packages/blocks/`. |
| `examples/` | The runnable apps the in-app guides are built around (ports 5101–5104). |
| `components/frame/` | The frame UI: input bar, sidebar, install, consent and handoff dialogs, app panel, default chat, app views. |
| `lib/bf/` | Protocol pieces with no browser state: card parsing, scopes, context envelopes, audio framing, CSP checks, card signatures, look-alike detection, JSON Patch. |
| `lib/data/`, `components/frame/data/` | The person's data ([data architecture](docs/data-architecture.md)): the Profile Vault and Interaction Log stores in IndexedDB, export and import, and the **Your data** panel, opened from the menu. |
| `lib/crypto/` | Encryption of both stores on the device: keys, sealing and the cross-tab write lock. |
| `lib/host/` | BlankFrame's runtime: local store (IndexedDB), grants, the agent relay (AG-UI and A2A adapters), MCP app sessions, the MCP Apps bridge host, audio capture, the assistant, and the mock model. |
| `packages/sdk`, `packages/blocks` | What app pages use. Not published yet. |
| `mocks/` | The five mock apps, each on its own origin. |
| `tests/unit`, `tests/e2e` | Vitest and Playwright. |

The `app/api/chat` route, `app/assistant.tsx` and `components/assistant-ui`
are left over from the assistant-ui starter and aren't used by the frame.

## Deploying the demo

The hosted demo runs on one small Fly.io machine; see [DEPLOY.md](DEPLOY.md).

## Licence

[Apache-2.0](LICENSE).
