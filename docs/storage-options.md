# Open question: where should a person's data live?

**Status:** open for discussion. Nothing here is decided, and it doesn't change
the plan in [data-architecture.md](data-architecture.md).
**Researched:** December 2026.

## The issue

BlankFrame is a web app, and it keeps a person's profile, memories and history
in the browser's storage (IndexedDB), encrypted. That keeps the data on their
device, but browser storage can disappear:

- the person clears their browsing data;
- the browser removes it to free space;
- Safari can delete a site's stored data after about seven days of browser use
  without a visit. Web apps added to the Home Screen are exempt.

The person then loses their profile and history, and, once tokens are signed on
the device (Phase 4a), the keys their apps recognise them by.

The same design leaves a second problem: getting onto another device. Today the
only way is to export a file and import it.

## What we'd like an answer to do

- **Keep data private.** BlankFrame stores none of it, and anything held
  elsewhere is locked so that only the person can open it.
- **Not lose it.** Clearing a browser shouldn't be the end of a profile.
- **Bring a new device in quickly.**
- **Just work.** No passwords to manage and no repeated prompts.
- **Cost little to run.** BlankFrame is open source, and storing people's data
  brings cost and responsibility.

No option we've found does all five.

## Where the working copy lives

| Option | For | Against |
|---|---|---|
| **Browser storage** (today) | Works in every browser; nothing to install | Can be deleted; one device only |
| **Browser storage, protected** (Home Screen install, a request for persistent storage, export reminders) | Small change; lowers the risk | The person has to do something; the risk remains |
| **Files in a folder the person picks** | Survives clearing the browser; a synced folder gives backup | Only Chromium browsers on desktop allow it, not Safari, Firefox or phones |
| **An installed app** (the web app in a wrapper such as Tauri) | Its files aren't cleared by a browser; one codebase | Signing, updates and store rules; services that trust BlankFrame's web address would need another way; embedded app screens and passkeys need testing; reverses the spec's "no native shells" |
| **A BlankFrame server** | The familiar model: no data loss, easy sign-in anywhere | Data is no longer only with the person, even if encrypted; running cost and responsibility |

## Where a second copy could go

In each case the frame locks the data before it leaves the device.

| Option | For | Against |
|---|---|---|
| **A file the person saves** (built) | No accounts, no services | Manual, and easy to forget |
| **The person's own cloud drive** (Dropbox, Google Drive, OneDrive) | They know where it is; BlankFrame runs no storage; makes browser deletion recoverable | A connector per provider; BlankFrame registers with each; the provider sees that they use it, and the size and timing of saves |
| **A server the person or their business runs** | Full control | Few people will |
| **Directly between two devices** (pair with a QR code) | No stored copy anywhere | Both devices needed; a small relay has to introduce them; no help if the only device is lost |

A cloud copy changes what we can truthfully say. "It does not exist on external
servers" would become something like "BlankFrame never stores your data. It
lives on your device and, if you choose, as a locked copy in your own cloud
storage."

### Staying signed in to a cloud drive

A web app with no server of its own gets limited access:

| Provider | What we understand so far |
|---|---|
| Google Drive | Access lasts about an hour. Renewing it may need a click from the person |
| OneDrive | [About a day](https://learn.microsoft.com/en-us/entra/msal/javascript/browser/token-lifetimes) before signing in again |
| Dropbox | [Longer access is possible](https://dropbox.tech/developers/using-oauth-2-0-with-offline-access); likely until the person revokes it |

None of this is tested.

### Could the person's agent do it?

**The model shouldn't write the data.** Saving has to be exact, a model can
truncate or corrupt a file, instructions hidden in app content could make it
overwrite a backup, and it may be a third party's model. This follows the rule
in the [sharing model](sharing-model.md): the model organises, code decides.

**The agent's host could hold the connection,** passing the locked file to the
drive without the model seeing it or the credential. That would remove the
repeat sign-ins for someone who runs their own agent, in the cloud or on a
machine that stays on. We know of no way to do it with a frontier lab's
connectors, and it doesn't help someone with no agent host. Whoever holds the
connection could delete or overwrite the copy, though not read it, so the drive
should keep older versions.

[MCP](https://modelcontextprotocol.io) could carry this without involving a
model, since the frame's code can call an MCP server itself. Google, for one,
publishes a [Drive MCP server](https://developers.google.com/workspace/guides/configure-mcp-servers).

## Getting onto a new device

The data and the key to open it have to arrive together.

| Route | How it works | Against |
|---|---|---|
| **Passkey** plus a copy | The passkey syncs through Apple, Google or a password manager, and unlocks the copy with Face ID or a fingerprint | Needs a passkey feature (PRF) that [not every browser supports](https://www.corbado.com/blog/passkeys-prf-webauthn) |
| **Recovery key** plus a copy | The person types or scans a key they saved | They have to have saved it |
| **Pairing** | Scan a code, and the old device sends everything | Needs the old device |

Moving keys between devices has a cost: they have to be exportable in locked
form, so bad code running in an unlocked frame could steal them rather than only
use them. Giving each device its own key is safer, and more work for apps.

## What others do

- **Local agents and desktop AI apps** (OpenClaw, Claude Code, Codex, Goose, Jan,
  LM Studio, Msty) keep data in files or a local database on disk. We found no
  built-in sync in the agent tools.
- **Browser-based AI interfaces** (big-AGI, TypingMind) use browser storage,
  [warn that clearing it loses chats](https://big-agi.com/docs/issue-missing-chats),
  and offer cloud sync as an extra.
- **Obsidian,** a notes app, keeps a folder of files and sells
  [encrypted sync](https://obsidian.md/help/sync/security).

## Still to check

- Whether a granted persistent storage request stops Safari's seven-day
  deletion.
- How often each cloud provider really asks a web app to sign in again.
- Whether pairing works across ordinary home and office networks.
- How embedded app screens and passkeys behave in an app wrapper.

## We'd like your view

- Would you trust a locked copy in your own cloud drive? Which drive?
- Would you install an app to keep your data safe?
- Is there an option we've missed?

Start a thread in [Discussions](https://github.com/johnspry/blankframe/discussions),
or open a design issue.
