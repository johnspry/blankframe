// @blankframe/blocks (spec §9.1): optional web components on the SDK.
// Developers place them anywhere and style them with CSS custom properties
// and ::part(). They can do nothing the app itself couldn't do over the
// bridge: audio capture, for instance, happens in the host's frame.

import type { BlankFrameClient, AgentEventParams } from "../../sdk/src/index";

let client: BlankFrameClient | undefined;
const threadListeners = new Set<(threadId: string) => void>();
let currentThread: string | undefined;

// Runs that have ended, so a composer can wait for one without racing its events.
const ended = new Set<string>();
const endWaiters = new Map<string, () => void>();
function onAgentEvent({ runId, event }: AgentEventParams) {
  if (event.type !== "RUN_FINISHED" && event.type !== "RUN_ERROR") return;
  ended.add(runId);
  endWaiters.get(runId)?.();
  endWaiters.delete(runId);
}
function runEnded(runId: string): Promise<void> {
  if (ended.has(runId)) return Promise.resolve();
  return new Promise((resolve) => endWaiters.set(runId, resolve));
}

function setThread(id: string) {
  if (currentThread === id) return;
  currentThread = id;
  for (const fn of threadListeners) fn(id);
}

const BASE_CSS = `
  :host { display: block; font: inherit; color: inherit; }
  button { font: inherit; cursor: pointer; border-radius: var(--bf-radius, 10px); border: 1px solid var(--bf-border, rgba(127,127,127,.4)); background: var(--bf-button-bg, transparent); color: inherit; padding: .5em .9em; }
  button:focus-visible, textarea:focus-visible { outline: 2px solid var(--bf-focus, #4c8bf5); outline-offset: 2px; }
`;

/**
 * Conversation in BlankFrame comes through the frame's input bar, so the
 * composer and mic render nothing there. They exist for other MCP Apps hosts.
 */
const frameDrawsInput = () => Boolean(client?.has("input"));

class BfComposer extends HTMLElement {
  private input!: HTMLTextAreaElement;
  private sendBtn!: HTMLButtonElement;
  private micBtn?: HTMLButtonElement;
  private micOn = false;

  connectedCallback() {
    if (frameDrawsInput()) {
      this.hidden = true;
      return;
    }
    if (this.shadowRoot) return;
    const root = this.attachShadow({ mode: "open" });
    const placeholder = this.getAttribute("placeholder") ?? "Message…";
    root.innerHTML = `<style>${BASE_CSS}
      .row { display: flex; gap: .5em; align-items: flex-end; background: var(--bf-composer-bg, rgba(127,127,127,.12)); border: 1px solid var(--bf-border, rgba(127,127,127,.4)); border-radius: var(--bf-radius, 14px); padding: .5em; }
      textarea { flex: 1; resize: none; border: 0; background: transparent; color: inherit; font: inherit; min-height: 1.6em; max-height: 8em; padding: .3em; }
    </style>
    <div class="row" part="container">
      <textarea part="input" rows="1" aria-label="${placeholder}" placeholder="${placeholder}"></textarea>
      <button part="mic" type="button" aria-pressed="false" hidden>🎙</button>
      <button part="send" type="button">Send</button>
    </div>`;
    this.input = root.querySelector("textarea")!;
    this.sendBtn = root.querySelector('[part="send"]')!;
    const mic = root.querySelector<HTMLButtonElement>('[part="mic"]')!;
    if (client?.audio.supported()) {
      mic.hidden = false;
      mic.setAttribute("aria-label", "Start microphone");
      this.micBtn = mic;
      mic.addEventListener("click", () => void this.toggleMic());
    }
    this.sendBtn.addEventListener("click", () => void this.send());
    this.input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        void this.send();
      }
    });
  }

  private async toggleMic() {
    if (!client || !this.micBtn) return;
    if (this.micOn) {
      await client.audio.stop();
      this.setMic(false);
      return;
    }
    const r = await client.audio.start(currentThread);
    this.setMic(r.ok);
    if (r.ok && r.threadId) setThread(r.threadId);
    if (!r.ok)
      this.dispatchEvent(
        new CustomEvent("bf-error", {
          detail: r.error,
          bubbles: true,
          composed: true,
        }),
      );
  }

  setMic(on: boolean) {
    this.micOn = on;
    this.micBtn?.setAttribute("aria-pressed", String(on));
    this.micBtn?.setAttribute(
      "aria-label",
      on ? "Stop microphone" : "Start microphone",
    );
  }

  private queue: Promise<void> = Promise.resolve();

  /** Sends now, or after the current run ends: a thread runs one turn at a time. */
  send() {
    const text = this.input.value.trim();
    if (!text || !client) return;
    this.input.value = "";
    this.dispatchEvent(
      new CustomEvent("bf-user-message", {
        detail: text,
        bubbles: true,
        composed: true,
      }),
    );
    this.queue = this.queue.then(() => this.runOne(text));
    return this.queue;
  }

  private async runOne(text: string) {
    try {
      const r = await client!.agent.run({
        threadId: currentThread,
        messages: [{ role: "user", content: text }],
      });
      setThread(r.threadId);
      await runEnded(r.runId);
    } catch (e) {
      this.dispatchEvent(
        new CustomEvent("bf-error", {
          detail: e instanceof Error ? e.message : String(e),
          bubbles: true,
          composed: true,
        }),
      );
    }
  }
}

class BfTranscript extends HTMLElement {
  private list!: HTMLElement;
  private live = new Map<string, HTMLElement>();
  private offs: (() => void)[] = [];

  connectedCallback() {
    if (this.shadowRoot) return;
    const root = this.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${BASE_CSS}
      ol { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: .5em; }
      li { padding: .5em .75em; border-radius: var(--bf-radius, 12px); max-width: 85%; white-space: pre-wrap; }
      li.user { align-self: flex-end; background: var(--bf-user-bg, rgba(76,139,245,.25)); }
      li.assistant { align-self: flex-start; background: var(--bf-assistant-bg, rgba(127,127,127,.15)); }
    </style><ol part="list" aria-live="polite"></ol>`;
    this.list = root.querySelector("ol")!;
    const onUser = (e: Event) =>
      this.add("user", (e as CustomEvent<string>).detail);
    document.addEventListener("bf-user-message", onUser);
    this.offs.push(() =>
      document.removeEventListener("bf-user-message", onUser),
    );
    if (client) this.offs.push(client.agent.onEvent((p) => this.onEvent(p)));
    if (client) {
      this.offs.push(
        client.audio.onTranscript((t) => {
          if (t.final) this.add(t.role, t.text);
        }) as () => void,
      );
    }
  }

  disconnectedCallback() {
    for (const off of this.offs) off();
    this.offs = [];
  }

  private add(role: "user" | "assistant", text: string) {
    const li = document.createElement("li");
    li.className = role;
    li.setAttribute("part", `message ${role}`);
    li.textContent = text;
    this.list.append(li);
    li.scrollIntoView?.({ block: "end" });
    return li;
  }

  private onEvent({ event }: AgentEventParams) {
    const id = String(event.messageId ?? "");
    if (event.type === "TEXT_MESSAGE_START")
      this.live.set(id, this.add("assistant", ""));
    if (event.type === "TEXT_MESSAGE_CONTENT") {
      const li = this.live.get(id) ?? this.add("assistant", "");
      this.live.set(id, li);
      li.textContent += String(event.delta ?? "");
    }
    if (event.type === "TEXT_MESSAGE_END") this.live.delete(id);
    if (event.type === "RUN_ERROR")
      this.add(
        "assistant",
        `⚠️ ${String(event.message ?? "Something went wrong.")}`,
      );
  }
}

class BfMic extends HTMLElement {
  private on = false;
  connectedCallback() {
    if (frameDrawsInput()) {
      this.hidden = true;
      return;
    }
    if (this.shadowRoot) return;
    const root = this.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${BASE_CSS}</style><button part="button" type="button" aria-pressed="false">🎙 <slot>Mic</slot></button>`;
    const btn = root.querySelector("button")!;
    if (!client?.audio.supported()) btn.disabled = true;
    btn.addEventListener("click", async () => {
      if (!client) return;
      if (this.on) {
        await client.audio.stop();
        this.on = false;
      } else {
        const r = await client.audio.start(currentThread);
        this.on = r.ok;
        if (r.threadId) setThread(r.threadId);
      }
      btn.setAttribute("aria-pressed", String(this.on));
    });
  }
}

/** Registers the blocks, bound to a connected client. Call once. */
export function defineBlocks(
  c: BlankFrameClient,
  { input = true }: { input?: boolean } = {},
) {
  client = c;
  c.agent.onEvent(onAgentEvent);
  // By default, what the user sends through the frame's input bar runs the app's
  // agent, one turn at a time. Pass { input: false } to handle it yourself.
  if (input) {
    let queue: Promise<void> = Promise.resolve();
    c.input.onInput(({ text, files }) => {
      if (!text && !files?.length) return;
      document.dispatchEvent(
        new CustomEvent("bf-user-message", {
          detail: text || files!.map((f) => f.name).join(", "),
        }),
      );
      queue = queue.then(async () => {
        try {
          const r = await c.agent.run({
            threadId: currentThread,
            messages: [{ role: "user", content: text }],
            ...(files?.length ? { forwardedProps: { files } } : {}),
          });
          setThread(r.threadId);
          await runEnded(r.runId);
        } catch (e) {
          document.dispatchEvent(
            new CustomEvent("bf-error", {
              detail: e instanceof Error ? e.message : String(e),
            }),
          );
        }
      });
    });
  }
  if (!customElements.get("bf-composer"))
    customElements.define("bf-composer", BfComposer);
  if (!customElements.get("bf-transcript"))
    customElements.define("bf-transcript", BfTranscript);
  if (!customElements.get("bf-mic")) customElements.define("bf-mic", BfMic);
}

export function onThread(fn: (threadId: string) => void) {
  threadListeners.add(fn);
  return () => threadListeners.delete(fn);
}
