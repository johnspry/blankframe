# @blankframe/blocks

Optional web components for BlankFrame apps, built on
[`@blankframe/sdk`](../sdk/README.md): a transcript, plus a composer and a mic
button for other MCP Apps hosts. Use them as they are, restyle them, or skip
them and build your own on the SDK. They can do nothing your page couldn't do
itself.

In BlankFrame, people type and talk through one input bar that the frame draws,
so `<bf-composer>` and `<bf-mic>` render nothing there.

> **Not published yet.** In this repository, import from
> `packages/blocks/src/index.ts`.

## Setup

```ts
import { connect } from "@blankframe/sdk";
import { defineBlocks, onThread } from "@blankframe/blocks";

const client = await connect({ name: "my-app", version: "1.0.0" });
defineBlocks(client);   // registers the elements and connects the input bar; call once

onThread((threadId) => { /* the blocks started or switched to a thread */ });
```

```html
<bf-transcript></bf-transcript>
<!-- Only needed if your page also runs in other MCP Apps hosts: -->
<bf-composer placeholder="Ask me anything…"></bf-composer>
<bf-mic>Talk</bf-mic>
```

All three share one current thread. In BlankFrame, each message from the input
bar runs the agent on that thread, and messages sent during a run are queued.
Pass `defineBlocks(client, { input: false })` to handle input yourself with
`client.input.onInput`.

## `<bf-composer>`

For other MCP Apps hosts; renders nothing in BlankFrame. A text box with
**Send** and, if the host offers audio, a mic toggle.
**Enter** sends; **Shift+Enter** adds a line.

- Each message runs the agent on the current thread. Messages sent while a
  run is in progress are queued, so turns never overlap.
- Attribute `placeholder` (also used as the text box's accessible name).
- Events (bubbling, composed):
  - `bf-user-message`: `detail` is the sent text;
  - `bf-error`: `detail` is the error message.
- Parts: `container`, `input`, `mic`, `send`.

## `<bf-transcript>`

The conversation: your user's messages, the agent's streamed replies, final
audio transcripts and errors. It's a polite live region.

- Parts: `list`, `message`, `user`, `assistant` (each message has
  `part="message user"` or `part="message assistant"`).

## `<bf-mic>`

For other MCP Apps hosts; renders nothing in BlankFrame. A standalone mic
toggle. It's disabled when the host offers no audio. The
slot sets its label.

- Part: `button`. `aria-pressed` reflects the mic state.

## Styling

CSS custom properties, set on the element or any ancestor:

| Property | Used for |
|---|---|
| `--bf-radius` | Corner radius |
| `--bf-border` | Borders |
| `--bf-focus` | Focus outline |
| `--bf-button-bg` | Button background |
| `--bf-composer-bg` | Composer background |
| `--bf-user-bg` | User message background |
| `--bf-assistant-bg` | Assistant message background |

For anything else, use `::part()`:

```css
bf-composer::part(send) { background: hotpink; color: black; }
bf-transcript::part(assistant) { font-family: "Space Mono", monospace; }
```

Night Deck ([mocks/ui/deck.ts](../../mocks/ui/deck.ts)) and Calendar
([mocks/ui/calendar-main.ts](../../mocks/ui/calendar-main.ts)) use them.
