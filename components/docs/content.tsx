// Building blocks for the docs pages: code from the examples, steps,
// callouts and links. Server components.

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { HOSTED_DEMO } from "@/lib/host/demo-apps";
import { CopyButton } from "./copy-button";
import { readSource } from "./source";

/** Code from an example file (optionally one region), or literal code. */
export function Code({
  file,
  region,
  children,
  title,
}: {
  file?: string;
  region?: string;
  children?: string;
  title?: string;
}) {
  const code = file ? readSource(file, region) : (children ?? "").trim();
  const label = title ?? file;
  return (
    <figure className="my-4 overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-100">
      <figcaption className="flex items-center justify-between border-b border-zinc-800 px-3 py-1.5 text-xs text-zinc-400">
        <span className="font-mono">{label ?? " "}</span>
        <CopyButton text={code} />
      </figcaption>
      <pre className="overflow-x-auto p-4 text-[13px] leading-relaxed">
        <code>{code}</code>
      </pre>
    </figure>
  );
}

export function Steps({ children }: { children: ReactNode }) {
  return <ol className="docs-steps my-6 space-y-10">{children}</ol>;
}

export function Step({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <li className="docs-step relative pl-11">
      <h2 className="mb-2 text-lg font-semibold">{title}</h2>
      {children}
    </li>
  );
}

export function Callout({
  kind = "note",
  children,
}: {
  kind?: "note" | "tip" | "warning";
  children: ReactNode;
}) {
  const styles = {
    note: "border-blue-300 bg-blue-50 text-blue-950 dark:bg-blue-950/40 dark:text-blue-100",
    tip: "border-emerald-300 bg-emerald-50 text-emerald-950 dark:bg-emerald-950/40 dark:text-emerald-100",
    warning:
      "border-amber-300 bg-amber-50 text-amber-950 dark:bg-amber-950/40 dark:text-amber-100",
  }[kind];
  const label = { note: "Note", tip: "Tip", warning: "Important" }[kind];
  return (
    <aside className={`my-4 rounded-lg border-l-4 px-4 py-3 text-sm ${styles}`}>
      <strong className="mr-1">{label}:</strong>
      {children}
    </aside>
  );
}

/** Opens BlankFrame's install screen for an example; the reader still reviews and confirms. */
export function TryIt({
  address,
  children,
}: {
  address: string;
  children: ReactNode;
}) {
  // The online demo runs only its own services, so an example has to run on the reader's computer.
  if (HOSTED_DEMO)
    return (
      <p className="border-border text-muted-foreground my-3 rounded-md border border-dashed px-4 py-2 text-sm">
        On your computer, with BlankFrame and this example running, this button
        would add <code>{address}</code>. The online demo only runs its own
        services.
      </p>
    );
  return (
    <Link
      href={`/demo?install=${encodeURIComponent(address)}`}
      className="my-3 inline-flex items-center gap-2 rounded-md bg-[oklch(0.55_0.2_260)] px-4 py-2 text-sm font-medium text-white no-underline hover:opacity-90"
    >
      {children}
    </Link>
  );
}

/** Technical detail, closed until someone asks for it. Native, so it works without JavaScript and with find-in-page. */
export function More({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <details className="docs-more group border-border border-b">
      <summary className="flex cursor-pointer list-none items-center gap-2 py-3 font-medium">
        <ChevronRight
          aria-hidden
          className="text-muted-foreground size-4 shrink-0 transition-transform group-open:rotate-90 motion-reduce:transition-none"
        />
        {title}
      </summary>
      <div className="pb-4 pl-6">{children}</div>
    </details>
  );
}

export function PageHeader({
  title,
  lead,
  time,
}: {
  title: string;
  lead: string;
  time?: string;
}) {
  return (
    <header className="border-border mb-8 border-b pb-6">
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="text-muted-foreground mt-3 text-lg">{lead}</p>
      {time && <p className="text-muted-foreground mt-2 text-sm">{time}</p>}
      {time && <ExampleNote />}
    </header>
  );
}

/** Guides describe how building would work: there's no live BlankFrame to publish to yet. */
export function ExampleNote() {
  return (
    <p className="mt-4 rounded-lg bg-amber-50 px-4 py-2.5 text-sm text-amber-950">
      <strong className="font-semibold">
        An example of how it would work.
      </strong>{" "}
      BlankFrame is a proof of concept. This guide runs against a copy of
      BlankFrame on your own computer; there’s no live BlankFrame to publish an
      app to yet.
    </p>
  );
}

export function Next({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <div className="border-border mt-12 border-t pt-6">
      <Link
        href={href}
        className="font-medium text-[oklch(0.55_0.2_260)] hover:underline"
      >
        Next: {children} →
      </Link>
    </div>
  );
}
