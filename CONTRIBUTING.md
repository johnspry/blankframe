# Contributing to BlankFrame

Thanks for taking a look. BlankFrame is a proof of concept, so right now the
most valuable contributions are **ideas and criticism**, more than code.

## Ways to help

- **Share your view.** Start a thread in Discussions: does the idea hold up?
  Would you build for it, or use it? What's missing or risky?
- **Question the design.** The [spec](docs/blankframe-spec.md),
  [sharing model](docs/sharing-model.md) and
  [data architecture](docs/data-architecture.md) explain the decisions and their
  reasons. Disagreement with a reason attached is very welcome.
- **Report a problem.** Something in the demo or docs broken or confusing?
  Open an issue.
- **Send a change.** Small fixes (typos, docs, bugs) can go straight to a pull
  request. For anything bigger, open an issue or discussion first, so we can
  agree on the direction before you spend time on it.

## Working on the code

You'll need Node.js 22 or later.

```bash
npm install
npm run dev:all
```

The frame is at http://localhost:3000/demo. The [README](README.md) explains the
layout, and the [developer guide](docs/developer-guide.md) is the full reference.

Before you open a pull request, please run:

```bash
npm run typecheck
npm run lint
npm test
npm run test:e2e
```

The end-to-end tests start the servers themselves. Run `npx playwright install`
once, or set `PW_CHROME_CHANNEL=chrome` to use an installed Chrome.

A few conventions:

- **Code and docs change together.** If you change behaviour, update the
  developer guide, the AI brief (`components/docs/ai-brief.ts`) and the
  `/docs` pages that describe it.
- **Guide code comes from `examples/`.** The docs pages read code from the
  example files by region markers, so edit the example, not the page.
- **Plain English in the UI and docs.** Short sentences; explain jargon the
  first time.
- Keep pull requests focused: one change per pull request is easiest to review.

## Licence

By contributing, you agree that your contributions are licensed under the
[Apache License 2.0](LICENSE), the same as the project.

## Conduct

Everyone taking part is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).
