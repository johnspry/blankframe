"use client";
// The default chat for Level 0 and Level 1 apps (spec §7.1, §7.2): the
// frame draws the conversation; the app supplies text, A2UI and MCP Apps
// widgets. Level 2 apps replace all of this with their own entry view.
// Because the frame draws this conversation, the frame also brings it back:
// opening the app continues the last saved conversation. Level 2 apps draw
// their own and can list saved threads over the bridge (bf/threads.list).

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { describeScope } from "@/lib/bf/scopes";
import { CUSTOM_A2UI, CUSTOM_MCP_APP, newId } from "@/lib/host/relay/events";
import type { AgentRunParams, ServiceInput } from "@/lib/bf/bridge";
import type { InstalledApp } from "@/lib/host/store";
import { Btn } from "./ui";
import { useHost, useHostState } from "./use-host";
import { A2uiView, WidgetFrame, type WidgetValue } from "./views";

type Item =
  | { kind: "text"; id: string; role: "user" | "assistant"; text: string }
  | { kind: "a2ui"; id: string; messages: unknown[] }
  | { kind: "widget"; id: string; value: WidgetValue }
  | {
      kind: "interrupt";
      id: string;
      interruptId: string;
      message: string;
      resolved?: "resolved" | "cancelled";
    }
  | { kind: "error"; id: string; text: string }
  | { kind: "earlier"; id: string; at: string };

/** The app's mark beside its replies: its initial on its accent colour. */
function Avatar({
  name,
  accent,
  fg,
}: {
  name: string;
  accent?: string;
  fg?: string;
}) {
  return (
    <span
      aria-hidden
      className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold"
      style={{
        background: accent ?? "var(--foreground)",
        color: fg ?? "var(--background)",
      }}
    >
      {name.slice(0, 1)}
    </span>
  );
}

/** Reply text, with numbered lines shown as a list. The words are kept exactly. */
function ReplyText({ text }: { text: string }) {
  const blocks: { list: boolean; lines: string[] }[] = [];
  for (const line of text.split("\n")) {
    const list = /^\s*\d+\.\s/.test(line);
    const last = blocks.at(-1);
    if (last && last.list === list) last.lines.push(line);
    else blocks.push({ list, lines: [line] });
  }
  return (
    <>
      {blocks.map((b, i) =>
        b.list ? (
          <ol key={i} className="my-2 space-y-1.5">
            {b.lines.map((l) => {
              const [, n, rest] = /^\s*(\d+\.)\s(.*)$/.exec(l) ?? [];
              return (
                <li key={l} className="flex gap-2.5">
                  <span className="w-5 shrink-0 text-right font-medium tabular-nums opacity-60">
                    {n}
                  </span>{" "}
                  <span>{rest}</span>
                </li>
              );
            })}
          </ol>
        ) : (
          <p key={i} className="whitespace-pre-wrap">
            {b.lines.join("\n")}
          </p>
        ),
      )}
    </>
  );
}

/** Shown while the app is working on a reply. */
function Typing() {
  return (
    <span className="flex h-6 items-center gap-1" aria-label="Replying">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="bf-typing size-1.5 rounded-full bg-current opacity-50"
          style={{ animationDelay: `${i * 160}ms` }}
        />
      ))}
    </span>
  );
}

export function DefaultChat({ app }: { app: InstalledApp }) {
  const host = useHost();
  const { grantsVersion, intents, chatInputs, settings } = useHostState();
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [granted, setGranted] = useState<string[]>([]);
  const threadId = useRef(newId("thread"));
  const listRef = useRef<HTMLDivElement>(null);
  // A thread runs one turn at a time, so loading and every run wait here in order.
  const queue = useRef<Promise<void>>(Promise.resolve());

  // Continue the last saved conversation. Only text is saved, so cards and
  // widgets from earlier turns don't come back; the app gets the text and its
  // saved state on the next run.
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current) return;
    resumed.current = true;
    queue.current = queue.current.then(async () => {
      if (!app.transcriptsEnabled) return;
      const last = (await host.store.listThreads(app.id))
        .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
        .at(-1);
      if (!last) return;
      const saved = await host.store.listMessages(last.id);
      if (!saved.length) return;
      threadId.current = last.id;
      setItems((xs) => [
        { kind: "earlier", id: "earlier", at: last.updatedAt },
        ...saved.map((m): Item => ({
          kind: "text",
          id: `saved_${m.id}`,
          role: m.role,
          text: m.text,
        })),
        ...xs,
      ]);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void host.grants.activeScopes(app.id).then(setGranted);
  }, [host, app.id, grantsVersion]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [items]);

  const run = async (params: Omit<AgentRunParams, "threadId"> | "opening") => {
    const opening = params === "opening";
    setBusy(true);
    try {
      const events = opening
        ? host.runOpening(app.id, threadId.current)
        : host.runAgent(app.id, { ...params, threadId: threadId.current });
      for await (const { event } of events) {
        const e = event as { type: string; [k: string]: unknown };
        if (e.type === "TEXT_MESSAGE_START") {
          setItems((xs) => [
            ...xs,
            {
              kind: "text",
              id: String(e.messageId),
              role: "assistant",
              text: "",
            },
          ]);
        } else if (e.type === "TEXT_MESSAGE_CONTENT") {
          setItems((xs) =>
            xs.map((x) =>
              x.kind === "text" && x.id === e.messageId
                ? { ...x, text: x.text + String(e.delta ?? "") }
                : x,
            ),
          );
        } else if (e.type === "CUSTOM" && e.name === CUSTOM_A2UI) {
          const messages = Array.isArray(e.value) ? e.value : [e.value];
          setItems((xs) => [
            ...xs,
            { kind: "a2ui", id: newId("a2ui"), messages },
          ]);
        } else if (e.type === "CUSTOM" && e.name === CUSTOM_MCP_APP) {
          setItems((xs) => [
            ...xs,
            {
              kind: "widget",
              id: newId("widget"),
              value: e.value as WidgetValue,
            },
          ]);
        } else if (e.type === "RUN_ERROR") {
          // The person didn't ask for the opening, so its failure isn't news to them.
          if (opening) continue;
          setItems((xs) => [
            ...xs,
            {
              kind: "error",
              id: newId("err"),
              text: String(e.message ?? "The app hit an error."),
            },
          ]);
        } else if (e.type === "RUN_FINISHED") {
          const outcome = e.outcome as
            | { type?: string; interrupts?: { id: string; message?: string }[] }
            | undefined;
          if (outcome?.type === "interrupt") {
            for (const i of outcome.interrupts ?? []) {
              setItems((xs) => [
                ...xs,
                {
                  kind: "interrupt",
                  id: newId("int"),
                  interruptId: i.id,
                  message: i.message ?? "The app needs your answer.",
                },
              ]);
            }
          }
        }
      }
    } catch (e) {
      if (!opening)
        setItems((xs) => [
          ...xs,
          {
            kind: "error",
            id: newId("err"),
            text: e instanceof Error ? e.message : String(e),
          },
        ]);
    } finally {
      setBusy(false);
    }
  };

  // Messages come from BlankFrame's input bar, and wait their turn in the queue.
  const send = ({ text, files }: ServiceInput) => {
    const t = text.trim();
    if (!t && !files?.length) return;
    const shown = files?.length
      ? [t, `Attached: ${files.map((f) => f.name).join(", ")}`]
          .filter(Boolean)
          .join("\n")
      : t;
    setItems((xs) => [
      ...xs,
      { kind: "text", id: newId("u"), role: "user", text: shown },
    ]);
    queue.current = queue.current.then(() =>
      run({
        messages: [{ role: "user", content: t }],
        ...(files?.length ? { forwardedProps: { files } } : {}),
      }),
    );
  };

  const waiting = chatInputs[app.id];
  useEffect(() => {
    if (waiting?.length)
      for (const input of host.takeChatInputs(app.id)) send(input);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting]);

  // A deep link or the assistant can open the app with something to say.
  const pending = intents[app.id];
  useEffect(() => {
    if (!pending) return;
    const text = host.takeIntent(app.id);
    if (text) send({ text });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending]);

  const answer = async (
    item: Extract<Item, { kind: "interrupt" }>,
    status: "resolved" | "cancelled",
  ) => {
    setItems((xs) =>
      xs.map((x) => (x.id === item.id ? { ...item, resolved: status } : x)),
    );
    await run({
      messages: [],
      resume: [{ interruptId: item.interruptId, status }],
    });
  };

  const missing = app.descriptor.scopes.runtime.filter(
    (s) => s !== "audio.input" && !granted.includes(s),
  );

  const theme = host.inputConfigFor(app.id).theme;
  const page = app.descriptor.ui.page;
  const pageStyle = page
    ? ({
        "--background": page.background,
        "--foreground": page.foreground,
        ...(page.muted ? { "--muted-foreground": page.muted } : {}),
        ...(page.border ? { "--border": page.border } : {}),
        color: page.foreground,
      } as CSSProperties)
    : undefined;

  // A service can start with something on screen.
  const hasOpening = Boolean(
    app.descriptor.ui.opening || app.descriptor.ui.openingTool,
  );
  const opened = useRef(false);
  useEffect(() => {
    if (!hasOpening || opened.current) return;
    opened.current = true;
    queue.current = queue.current.then(() => run("opening"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasOpening]);

  const startNew = () => {
    threadId.current = newId("thread");
    setItems([]);
    if (hasOpening) queue.current = queue.current.then(() => run("opening"));
  };

  return (
    <div className="bg-background flex h-full flex-col pt-14" style={pageStyle}>
      {/* The input bar floats over the bottom of the screen. */}
      <div
        className={`mx-auto flex min-h-0 w-full max-w-[720px] flex-1 flex-col ${settings.demoGuides ? "pb-32" : "pb-24"}`}
      >
        <div
          ref={listRef}
          className="flex flex-1 flex-col gap-5 overflow-auto px-4 py-4"
          aria-live="polite"
          data-testid="chat-log"
        >
          {items.map((x) => {
            if (x.kind === "text")
              return x.role === "user" ? (
                <p
                  key={x.id}
                  data-role="user"
                  className="bf-page max-w-[80%] self-end rounded-[20px] rounded-br-md px-4 py-2.5 whitespace-pre-wrap shadow-sm"
                  style={{
                    background: theme?.accent ?? "var(--foreground)",
                    color: theme?.accentForeground ?? "var(--background)",
                  }}
                >
                  {x.text}
                </p>
              ) : (
                <div
                  key={x.id}
                  className="bf-page flex max-w-[90%] gap-3"
                  data-role="assistant"
                >
                  <Avatar
                    name={app.descriptor.name}
                    accent={theme?.accent}
                    fg={theme?.accentForeground}
                  />
                  <div className="border-border/70 min-w-0 rounded-[20px] rounded-tl-md border bg-[color-mix(in_oklch,var(--foreground)_4%,transparent)] px-4 py-2.5 leading-relaxed">
                    {x.text ? <ReplyText text={x.text} /> : <Typing />}
                  </div>
                </div>
              );
            if (x.kind === "earlier")
              return (
                <p
                  key={x.id}
                  className="text-muted-foreground self-center text-center text-[13px]"
                  data-testid="earlier"
                >
                  Continuing your conversation from{" "}
                  {new Date(x.at).toLocaleDateString(undefined, {
                    day: "numeric",
                    month: "short",
                  })}{" "}
                  ·{" "}
                  <button
                    type="button"
                    disabled={busy}
                    className="font-medium underline-offset-2 hover:underline"
                    onClick={startNew}
                  >
                    Start a new one
                  </button>
                </p>
              );
            if (x.kind === "a2ui")
              return (
                <div key={x.id} className="bf-page pl-10">
                  <A2uiView messages={x.messages} />
                </div>
              );
            if (x.kind === "widget")
              return (
                <div key={x.id} className="bf-page pl-10">
                  <WidgetFrame appId={app.id} value={x.value} />
                </div>
              );
            if (x.kind === "error")
              return (
                <p
                  key={x.id}
                  role="alert"
                  className="rounded-xl bg-red-100 px-4 py-3 text-sm text-red-900 dark:bg-red-900/40 dark:text-red-200"
                >
                  {x.text}
                </p>
              );
            return (
              <div
                key={x.id}
                className="border-border rounded-2xl border p-4"
                data-testid="interrupt"
              >
                <p className="mb-3 font-medium">{x.message}</p>
                {x.resolved ? (
                  <p className="text-muted-foreground text-sm">
                    {x.resolved === "resolved"
                      ? "You said yes."
                      : "You said no."}
                  </p>
                ) : (
                  <div className="flex gap-2">
                    <Btn
                      variant="primary"
                      disabled={busy}
                      onClick={() => void answer(x, "resolved")}
                    >
                      Yes
                    </Btn>
                    <Btn
                      disabled={busy}
                      onClick={() => void answer(x, "cancelled")}
                    >
                      No
                    </Btn>
                  </div>
                )}
              </div>
            );
          })}
          {busy &&
            items.at(-1)?.kind === "text" &&
            (items.at(-1) as { role?: string }).role === "user" && (
              <div className="bf-page flex gap-3" data-testid="typing">
                <Avatar
                  name={app.descriptor.name}
                  accent={theme?.accent}
                  fg={theme?.accentForeground}
                />
                <div className="border-border/70 rounded-[20px] rounded-tl-md border bg-[color-mix(in_oklch,var(--foreground)_4%,transparent)] px-4 py-2">
                  <Typing />
                </div>
              </div>
            )}
        </div>
        {missing.length > 0 && (
          <div className="flex flex-wrap gap-2 px-4 pt-2">
            {missing.map((s) => (
              <Btn
                key={s}
                className="rounded-full text-xs"
                onClick={() => void host.requestConsent(app.id, [s])}
              >
                Share: {describeScope(s).label}
              </Btn>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
