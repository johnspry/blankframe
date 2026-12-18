# Deploying the hosted demo

The hosted demo is one small [Fly.io](https://fly.io) machine running
BlankFrame and the pretend services together. Each service keeps its own port
on the same address (for example `https://blankframe-demo.fly.dev:4004`), so
each one is still its own origin, exactly as on your computer. The docs
examples (ports 5101–5104) aren't hosted: the guides tell readers to run them
locally.

**Cost:** about $5 a month. That's a small shared machine, which is suspended
when nobody is using it (its memory is saved, so the next visit picks up in
about a second instead of waiting for a fresh start), plus a dedicated IPv4 address, which the extra ports need.
Fly asks for a card when you sign up.

## What's different on the hosted demo

These are set in `fly.toml`:

| Setting | What it does |
|---|---|
| `NEXT_PUBLIC_BF_APPS_HOST` (build) | Where the browser finds the demo services. While it's set, BlankFrame refuses to install anything else, and the docs' "Add to BlankFrame" buttons become notes. |
| `BF_HOST_ORIGIN` | BlankFrame's public address: the token issuer the services check. |
| `BF_PUBLIC_HOST` | The services' public host, for their own cards and addresses. |
| `BF_ALLOW_LOCAL_APPS=false` | The install check never reaches local addresses. |

New visitors find Night Deck, Trip planner and Calendar already added, with
nothing granted, so each still asks before it gets anything. A visitor who removes
one doesn't get it back. (Locally, `NEXT_PUBLIC_BF_PREINSTALL=1` does the same.)

Each visitor gets their own Calendar and Notes (per connection, reset on
reload), so visitors never see each other's data. The demo's agent is a local
stand-in, so no model API key is needed.

## First deploy

1. Install the Fly CLI and sign in:

   ```bash
   brew install flyctl
   ```

   ```bash
   fly auth login
   ```

2. Pick an app name. `blankframe-demo` is in `fly.toml`; if it's taken,
   replace it everywhere in that file (it's in four settings).

3. Create the app without deploying it:

   ```bash
   fly apps create blankframe-demo
   ```

4. Give it a dedicated IPv4 address (the services' ports need one) and a
   shared IPv6 address:

   ```bash
   fly ips allocate-v4 --app blankframe-demo
   ```

   ```bash
   fly ips allocate-v6 --app blankframe-demo
   ```

5. Deploy, on one machine only:

   ```bash
   fly deploy --ha=false
   ```

6. Open `https://blankframe-demo.fly.dev`, go to the demo, sign in, and add a
   service. The very first visit after a deploy takes a few seconds while the
   machine starts; after that, a quiet spell only suspends it.

## Later deploys

```bash
fly deploy --ha=false
```

## Run exactly one machine

The demo services keep their sessions in memory, and so does BlankFrame's
sign-in key. With two machines, Fly spreads requests between them, and a
service is asked about a session it never opened (Calendar says "Server not
initialized"). `fly deploy` adds a second machine unless told not to. To go
back to one:

```bash
fly scale count 1
```

## Afterwards

- If the address changes, update the demo link in `README.md` (the "See it" line).
- If the repository isn't `github.com/johnspry/blankframe`, update
  `lib/site.ts` and `.github/ISSUE_TEMPLATE/config.yml`.
