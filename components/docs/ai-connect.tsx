"use client";

import { useState, useSyncExternalStore } from "react";
import { buildPrompt } from "./ai-brief";
import { CopyButton } from "./copy-button";

const subscribe = () => () => {};

/** The address people are reading from. The server's guess is the development default. */
function useOrigin() {
  return useSyncExternalStore(
    subscribe,
    () => window.location.origin,
    () => "http://localhost:3000",
  );
}

function Block({
  title,
  text,
  scroll = false,
}: {
  title: string;
  text: string;
  scroll?: boolean;
}) {
  return (
    <figure className="my-4 overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-100">
      <figcaption className="flex items-center justify-between border-b border-zinc-800 px-3 py-1.5 text-xs text-zinc-400">
        <span>{title}</span>
        <CopyButton text={text} label={`Copy ${title.toLowerCase()}`} />
      </figcaption>
      <pre
        tabIndex={scroll ? 0 : undefined}
        className={`overflow-auto p-4 text-[13px] leading-relaxed whitespace-pre-wrap ${scroll ? "max-h-80" : ""}`}
      >
        <code>{text}</code>
      </pre>
    </figure>
  );
}

export function PromptBlock() {
  return <Block title="Prompt" text={buildPrompt(useOrigin())} scroll />;
}

export function OneLineBlock() {
  return (
    <Block
      title="One-line prompt"
      text={`Read ${useOrigin()}/llms.txt and follow it. Then help me build an app for BlankFrame.`}
    />
  );
}

export function EndpointTable() {
  const origin = useOrigin();
  const rows = [
    ["/llms.txt", "The brief, as Markdown. Start here."],
    [
      "/llms-full.txt",
      "The brief, the whole developer guide and the example source, in one file.",
    ],
    [
      "/api/docs",
      "A JSON index of every guide section and source file, each with its URL.",
    ],
    [
      "/api/docs/guide/<section>",
      "One section of the developer guide, as Markdown.",
    ],
    ["/api/docs/source/<path>", "One runnable example, mock app or SDK file."],
  ];
  return (
    <table>
      <thead>
        <tr>
          <th>GET</th>
          <th>Returns</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([path, what]) => (
          <tr key={path}>
            <td>
              {path.includes("<") ? (
                <code className="break-all">{origin + path}</code>
              ) : (
                <a href={path}>
                  <code className="break-all">{origin + path}</code>
                </a>
              )}
            </td>
            <td>{what}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function McpBlocks() {
  const url = `${useOrigin()}/api/mcp`;
  const config = JSON.stringify(
    { mcpServers: { "blankframe-docs": { type: "http", url } } },
    null,
    2,
  );
  return (
    <>
      <Block title="Server address" text={url} />
      <Block title="Example config" text={config} />
    </>
  );
}

/** Fetches on click, so the whole reference isn't sent with the page. */
export function CopyFullReference() {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const copy = async () => {
    try {
      // Passing a promise keeps this inside the click, which Safari requires.
      const text = fetch("/llms-full.txt").then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        return new Blob([await r.text()], { type: "text/plain" });
      });
      await navigator.clipboard.write([
        new ClipboardItem({ "text/plain": text }),
      ]);
      setState("copied");
    } catch {
      setState("failed");
    }
  };
  return (
    <p>
      <button
        type="button"
        onClick={copy}
        className="rounded-md bg-[oklch(0.55_0.2_260)] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
      >
        {state === "copied" ? "Copied" : "Copy the full reference"}
      </button>
      {state === "failed" && (
        <span role="alert" className="ml-3 text-sm">
          Couldn’t copy it. Open <a href="/llms-full.txt">/llms-full.txt</a> and
          copy from there.
        </span>
      )}
    </p>
  );
}
