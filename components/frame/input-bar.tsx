"use client";
// BlankFrame's input bar: the one place people type, talk and attach files. The
// frame draws it, outside every service, so nothing reaches a service until the
// message has been routed. A service can move and restyle the bar, never hide it.
//
// Voice: raw audio goes straight to a service that takes it, and the service
// does its own transcribing. How spoken requests reach the router is still open.

import { ArrowUp, Mic, Paperclip, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { InputFile } from "@/lib/bf/bridge";
import { AiPointer, SuggestionList, useSuggestions } from "./demo-guide";
import { Btn, Modal } from "./ui";
import { useHost, useHostState } from "./use-host";

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const DEFAULT_WIDTH = 720;
const REPLY_MS = 8000;

function readFile(file: File): Promise<InputFile> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve({
        name: file.name,
        type: file.type,
        size: file.size,
        dataUrl: String(reader.result),
      });
    reader.onerror = () => reject(new Error(`Couldn't read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

export function InputBar() {
  const host = useHost();
  const { activeAppId, apps, inputConfig, assistant, mic, settings } =
    useHostState();
  const active = apps.find((a) => a.id === activeAppId);
  void inputConfig; // Read through inputConfigFor; here so a change re-renders the bar.
  const config = host.inputConfigFor(activeAppId);
  const theme = config.theme ?? {};

  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [review, setReview] = useState<{
    appId: string;
    text: string;
    files: File[];
  }>();
  const [listOpen, setListOpen] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const groups = useSuggestions(text);
  const options = groups.flatMap((g) => g.items);
  const showList = listOpen && options.length > 0;
  const box = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);

  // A new service on screen: anything the agent said about the last one has gone stale.
  useEffect(() => {
    box.current?.focus();
    host.clearReply();
  }, [host, activeAppId]);

  const send = (message = text.trim()) => {
    setListOpen(false);
    if (!message && !files.length) return;
    const route = host.route(message);
    setText("");
    setFiles([]);
    if (route.to === "agent") {
      if (files.length)
        host.notify(
          "I can't read files yet, so I didn't keep that attachment.",
          "info",
        );
      if (message) void host.assistantSend(route.text);
      return;
    }
    host.clearReply();
    if (files.length) setReview({ appId: route.appId, text: message, files });
    else host.deliverInput(route.appId, { text: message });
  };

  // A suggestion appears in the box for a moment, then goes through like anything typed.
  const pickTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(pickTimer.current), []);
  const pick = (suggestion: string) => {
    setListOpen(false);
    setText(suggestion);
    box.current?.focus();
    clearTimeout(pickTimer.current);
    pickTimer.current = setTimeout(() => send(suggestion), 450);
  };

  const share = async () => {
    if (!review) return;
    const { appId, text: message, files: chosen } = review;
    setReview(undefined);
    try {
      host.deliverInput(appId, {
        text: message,
        files: await Promise.all(chosen.map(readFile)),
      });
    } catch (e) {
      host.notify(e instanceof Error ? e.message : String(e), "warning");
    }
  };

  const attach = (list: FileList | null) => {
    const picked = [...(list ?? [])];
    const tooBig = picked.filter((f) => f.size > MAX_FILE_BYTES);
    if (tooBig.length)
      host.notify(`${tooBig[0].name} is over 10 MB.`, "warning");
    setFiles((xs) => [
      ...xs,
      ...picked.filter((f) => f.size <= MAX_FILE_BYTES),
    ]);
    if (picker.current) picker.current.value = "";
  };

  const micOn = mic?.appId === activeAppId && Boolean(activeAppId);
  const talk = () => {
    if (micOn) return void host.stopAudio("user");
    if (!active)
      return host.notify(
        "Talking to BlankFrame isn't available yet. Type instead.",
        "info",
      );
    if (!active.descriptor.audio?.input?.includes("stream"))
      return host.notify(
        `${active.descriptor.name} doesn't take voice.`,
        "info",
      );
    host
      .startAudio(active.id)
      .catch((e: unknown) =>
        host.notify(
          e instanceof Error ? e.message : String(e),
          "warning",
          active.id,
        ),
      );
  };

  const width = Math.min(config.width ?? DEFAULT_WIDTH, 960);
  const clamped = `min(${width}px, 100% - 32px)`;
  const y = config.placement?.y ?? "bottom";
  const x = config.placement?.x ?? "center";
  // A bar along the top stays clear of the menu icon.
  const left =
    x === "left"
      ? y === "top"
        ? "68px"
        : "16px"
      : x === "right"
        ? `calc(100% - ${clamped} - 16px)`
        : `calc(50% - ${clamped} / 2)`;
  // With nothing open, the input is the whole interface, so it sits mid-screen.
  const position = !active
    ? { bottom: "calc(50% - 32px)" }
    : y === "top"
      ? { top: "16px" }
      : { bottom: "20px" };

  const ink = theme.foreground ?? "#ffffff";
  const accent = theme.accent ?? "#ffffff";

  return (
    <>
      <div
        className={`bf-dock absolute z-30 flex gap-2 ${y === "top" && active ? "flex-col-reverse" : "flex-col"}`}
        style={{ left, width: clamped, ...position }}
      >
        <AgentReply busy={assistant.busy} />
        {mic && <MicStatus />}
        <div
          className={`relative flex gap-2 ${y === "top" && active ? "flex-col-reverse" : "flex-col"}`}
        >
          {showList && (
            <SuggestionList
              groups={groups}
              highlighted={options[highlight]}
              opensDown={!active || y === "top"}
              onPick={pick}
            />
          )}
          <AiPointer pointsDown={!(y === "top" && active)} />
          <div
            data-frame="input-bar"
            data-app={active?.descriptor.name ?? ""}
            className="bf-bar p-1.5"
            style={{
              background: theme.background ?? "#111111",
              color: ink,
              borderColor: theme.border ?? "#3a3d44",
              borderRadius: theme.radius ?? 28,
            }}
          >
            {files.length > 0 && (
              <ul
                className="flex flex-wrap gap-1 px-2 pt-1 pb-1 text-sm"
                aria-label="Attachments"
              >
                {files.map((f, i) => (
                  <li
                    key={`${f.name}-${i}`}
                    className="flex items-center gap-1 font-medium"
                  >
                    {f.name}
                    <button
                      type="button"
                      aria-label={`Remove ${f.name}`}
                      className="grid size-6 place-items-center"
                      onClick={() =>
                        setFiles((xs) => xs.filter((_, j) => j !== i))
                      }
                    >
                      <X aria-hidden className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <form
              className="flex items-end gap-0.5"
              onSubmit={(e) => {
                e.preventDefault();
                send();
              }}
            >
              <input
                ref={picker}
                type="file"
                multiple
                hidden
                aria-hidden
                tabIndex={-1}
                onChange={(e) => attach(e.target.files)}
                data-testid="file-picker"
              />
              <button
                type="button"
                aria-label="Attach a file"
                className="bf-bar-btn"
                onClick={() => picker.current?.click()}
              >
                <Paperclip aria-hidden className="size-[18px]" />
              </button>
              <textarea
                ref={box}
                aria-label="Message"
                rows={1}
                role="combobox"
                aria-expanded={showList}
                aria-controls="bf-suggestions"
                aria-autocomplete="list"
                value={text}
                onClick={() => setListOpen(true)}
                onBlur={() => setListOpen(false)}
                onChange={(e) => {
                  setText(e.target.value);
                  setHighlight(-1);
                  setListOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    setListOpen(false);
                  } else if (
                    (e.key === "ArrowDown" || e.key === "ArrowUp") &&
                    options.length
                  ) {
                    e.preventDefault();
                    const step = e.key === "ArrowDown" ? 1 : -1;
                    setHighlight(
                      showList
                        ? (highlight +
                            step +
                            options.length +
                            (highlight < 0 && step < 0 ? 1 : 0)) %
                            options.length
                        : 0,
                    );
                    setListOpen(true);
                  } else if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    if (showList && options[highlight])
                      pick(options[highlight].text);
                    else send();
                  }
                }}
                placeholder={
                  settings.demoGuides
                    ? "Click here"
                    : (config.placeholder ??
                      (active
                        ? `Message ${active.descriptor.name}, or ask for another app`
                        : "Ask for anything, or type an app's address"))
                }
                className="bf-bar-input min-w-0 flex-1 bg-transparent px-1 py-[11px] text-base outline-none"
              />
              <button
                type="button"
                aria-label={micOn ? "Stop talking" : "Talk"}
                aria-pressed={micOn}
                className="bf-bar-btn"
                style={
                  micOn
                    ? { background: "#dc2626", color: "#ffffff" }
                    : undefined
                }
                onClick={talk}
              >
                <Mic aria-hidden className="size-[18px]" />
              </button>
              <button
                type="submit"
                aria-label="Send"
                className="bf-bar-btn"
                style={{
                  background: accent,
                  color: theme.accentForeground ?? "#111111",
                }}
              >
                <ArrowUp aria-hidden className="size-[18px]" />
              </button>
            </form>
          </div>
        </div>
      </div>
      {review && (
        <Modal
          title={`Share with ${apps.find((a) => a.id === review.appId)?.descriptor.name ?? "this app"}?`}
          onClose={() => setReview(undefined)}
        >
          <p className="text-muted-foreground mb-2 text-sm">
            Exactly this, just this once:
          </p>
          <ul
            className="mb-4 list-inside list-disc text-sm"
            data-testid="file-review"
          >
            {review.files.map((f) => (
              <li key={f.name}>{f.name}</li>
            ))}
          </ul>
          <div className="flex justify-end gap-2">
            <Btn onClick={() => setReview(undefined)}>Don&apos;t share</Btn>
            <Btn variant="primary" onClick={() => void share()}>
              Share
            </Btn>
          </div>
        </Modal>
      )}
    </>
  );
}

/** The agent's latest answer, just above the bar. It's the only time the agent is visible. */
function AgentReply({ busy }: { busy: boolean }) {
  const host = useHost();
  const { assistant } = useHostState();
  const last = assistant.messages[assistant.messages.length - 1];
  const reply =
    !assistant.replyHidden && last?.role === "assistant"
      ? last.text
      : undefined;

  useEffect(() => {
    if (!reply) return;
    const t = setTimeout(() => host.clearReply(), REPLY_MS);
    return () => clearTimeout(t);
  }, [host, reply, last]);

  if (busy)
    return (
      <p
        role="status"
        className="self-start rounded-2xl bg-[#111111] px-3.5 py-2 text-sm text-white"
      >
        Working on it…
      </p>
    );
  if (!reply) return null;
  return (
    <div
      role="status"
      data-testid="assistant-reply"
      className="flex max-h-[40vh] items-start gap-2 overflow-auto rounded-2xl bg-[#111111] py-2 pr-2 pl-3.5 text-sm text-white"
    >
      <p className="flex-1 py-1 leading-snug whitespace-pre-wrap">{reply}</p>
      <button
        type="button"
        aria-label="Dismiss"
        className="grid size-8 shrink-0 place-items-center"
        onClick={() => host.clearReply()}
      >
        <X aria-hidden className="size-4" />
      </button>
    </div>
  );
}

/** Which service is hearing the mic, always visible while it's on. */
function MicStatus() {
  const host = useHost();
  const { mic } = useHostState();
  if (!mic) return null;
  return (
    <div
      role="status"
      data-frame="mic"
      className="flex items-center gap-3 self-center rounded-full bg-red-600 px-4 py-2 text-sm text-white"
    >
      <span
        aria-hidden
        className="inline-block size-2.5 rounded-full bg-white"
        style={{ opacity: 0.4 + Math.min(0.6, mic.level * 6) }}
      />
      <span>
        {mic.paused ? "Mic paused" : "Mic on"} · {mic.appName}
      </span>
      <button
        type="button"
        className="rounded-full bg-white/20 px-2"
        onClick={() => host.toggleMicPause()}
      >
        {mic.paused ? "Resume" : "Pause"}
      </button>
      <button
        type="button"
        className="rounded-full bg-white px-2 text-red-700"
        onClick={() => void host.stopAudio("user")}
      >
        Stop
      </button>
    </div>
  );
}
