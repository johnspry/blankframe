"use client";
// "Your data": what BlankFrame keeps about you. It opens on an overview of
// the two separate places (About you, the Profile Vault; Your activity, the
// Interaction Log), and each step down shows one thing at a time.
// Each page has one short note on how that part of your data works.
// It shows the real Phase 1 stores in this browser (lib/data/panel-store.ts).

import {
  ArrowLeft,
  HardDriveDownload,
  MessagesSquare,
  UserRound,
  X,
} from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useDataPanel, type DataPage } from "@/lib/data/panel-store";
import { useHost, useHostState } from "../use-host";
import { InfoNote } from "./kit";
import {
  AppPage,
  AuditPage,
  LogPage,
  ThreadPage,
  shownCompartments,
} from "./log-pages";
import { ImportPage, PortablePage } from "./portable-pages";
import {
  ItemPage,
  ListPage,
  ProfilePage,
  SuggestionsPage,
  VaultPage,
} from "./vault-pages";

export function DataPanel() {
  const host = useHost();
  const open = useDataPanel((s) => s.open);
  useEffect(() => useDataPanel.getState().bind(host), [host]);
  return open ? <Panel /> : null;
}

function Panel() {
  const stack = useDataPanel((s) => s.stack);
  const loaded = useDataPanel((s) => s.loaded);
  const { hide, back, reload } = useDataPanel.getState();
  const { apps, grantsVersion, assistant } = useHostState();
  // Apps, permissions and the agent can change while the panel is open.
  useEffect(() => {
    void reload();
  }, [reload, apps, grantsVersion, assistant.messages.length]);
  const page = stack.at(-1)!;
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Escape steps back a page first, then closes.
      if (useDataPanel.getState().stack.length > 1) back();
      else hide();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, [hide, back]);

  // Each page starts at the top, with focus on its heading.
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
    scroller.current?.querySelector<HTMLElement>("h2")?.focus();
  }, [stack.length, page]);

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/40 sm:p-4"
      data-frame="modal"
      data-testid="data-panel"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) hide();
      }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="bg-background flex h-full w-full max-w-lg flex-col overflow-hidden shadow-2xl sm:h-[min(88vh,780px)] sm:rounded-2xl sm:border"
      >
        <header className="flex h-14 shrink-0 items-center gap-2 px-3">
          {stack.length > 1 ? (
            <button
              type="button"
              className="hover:bg-muted flex h-10 items-center gap-1 rounded-full pr-3 pl-2 text-sm font-medium"
              onClick={back}
            >
              <ArrowLeft aria-hidden className="size-4" />
              Back
            </button>
          ) : (
            <span className="w-2" />
          )}
          <span
            id={titleId}
            className="flex-1 text-center text-sm font-semibold"
          >
            Your data
          </span>
          <button
            type="button"
            aria-label="Close"
            className="text-muted-foreground hover:bg-muted grid size-10 place-items-center rounded-full"
            onClick={hide}
          >
            <X aria-hidden className="size-5" />
          </button>
        </header>

        <div
          ref={scroller}
          key={stack.length}
          className="bf-page flex-1 space-y-6 overflow-y-auto px-4 pt-2 pb-8 sm:px-6 [&_h2]:outline-none"
          tabIndex={-1}
        >
          {loaded && <PageView page={page} />}
        </div>

        <ChangeToast />
      </div>
    </div>
  );
}

function PageView({ page }: { page: DataPage }) {
  switch (page.v) {
    case "home":
      return <HomePage />;
    case "vault":
      return <VaultPage />;
    case "profile":
      return <ProfilePage />;
    case "suggestions":
      return <SuggestionsPage />;
    case "list":
      return <ListPage kind={page.kind} />;
    case "item":
      return <ItemPage id={page.id} />;
    case "log":
      return <LogPage />;
    case "app":
      return <AppPage compartment={page.compartment} />;
    case "thread":
      return <ThreadPage id={page.id} highlight={page.highlight} />;
    case "audit":
      return <AuditPage compartment={page.compartment} />;
    case "portable":
      return <PortablePage />;
    case "import":
      return <ImportPage />;
  }
}

function HomePage() {
  const snap = useDataPanel((s) => s.snap);
  const push = useDataPanel((s) => s.push);
  const { settings } = useHostState();
  const records = snap.vault.records.filter((r) => !r.deleted);
  const memories = records.filter(
    (r) => r.kind === "memory" && r.policy.confirmed,
  ).length;
  const suggestions = records.filter((r) => !r.policy.confirmed).length;
  const apps = shownCompartments(snap).filter(
    (c) => c.appId !== "assistant",
  ).length;
  const conversations = snap.log.threads.length;

  return (
    <>
      <div className="px-1 pt-2">
        <h2 tabIndex={-1} className="text-2xl font-semibold tracking-tight">
          What BlankFrame keeps
        </h2>
        <p className="text-muted-foreground mt-1 text-[15px] leading-snug">
          Two separate things, both stored on this device, encrypted.
        </p>
      </div>

      <div className="grid gap-3">
        <Place
          icon={<UserRound aria-hidden className="size-5" />}
          title="About you"
          text="Your profile, preferences and memories."
          meta={`${memories} memories`}
          badge={suggestions ? `${suggestions} to review` : undefined}
          onClick={() => push({ v: "vault" })}
        />
        <Place
          icon={<MessagesSquare aria-hidden className="size-5" />}
          title="Your activity"
          text="Your conversations and history, app by app."
          meta={`${apps} ${apps === 1 ? "app" : "apps"} · ${conversations} ${conversations === 1 ? "conversation" : "conversations"}`}
          onClick={() => push({ v: "log" })}
        />
        <Place
          icon={<HardDriveDownload aria-hidden className="size-5" />}
          title="Take it with you"
          text="Download a copy, or bring in a profile from another BlankFrame."
          meta="Your profile and your conversations are always separate files"
          onClick={() => push({ v: "portable" })}
        />
      </div>

      <InfoNote>
        <span className="mb-2 block font-semibold">
          How the two fit together
        </span>
        <span
          className="flex items-center gap-2 text-xs font-semibold"
          aria-hidden
        >
          <span className="bg-background rounded-md border px-2 py-1 whitespace-nowrap">
            Your activity
          </span>
          <span className="flex min-w-16 flex-1 flex-col items-center">
            <span className="text-[11px] font-normal whitespace-nowrap">
              suggests memories
            </span>
            <span className="flex w-full items-center">
              <span className="border-muted-foreground/50 flex-1 border-t border-dashed" />
              <span className="-ml-0.5 leading-none">›</span>
            </span>
          </span>
          <span className="bg-background rounded-md border px-2 py-1 whitespace-nowrap">
            About you
          </span>
        </span>
        <span className="mt-2 block">
          They&apos;re stored apart, so you can download your profile without
          your chats, or delete your chats without losing your profile. Nothing
          moves from one to the other unless you confirm it.
        </span>
      </InfoNote>

      {settings.demoGuides && (
        <p className="text-muted-foreground px-1 text-[13px]">
          Your profile and memories start as sample data for a person called
          Sam. Everything here is real: changes are saved in this browser.
        </p>
      )}
    </>
  );
}

function Place({
  icon,
  title,
  text,
  meta,
  badge,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  meta: string;
  badge?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="bg-card hover:bg-muted/50 flex w-full items-start gap-4 rounded-2xl border p-4 text-left transition-colors"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[color-mix(in_oklch,var(--bf-accent)_14%,transparent)] text-[var(--bf-accent)]">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="text-[17px] font-semibold">{title}</span>
          {badge && (
            <span className="rounded-full bg-[var(--bf-accent)] px-2 py-0.5 text-xs font-medium text-white">
              {badge}
            </span>
          )}
        </span>
        <span className="mt-0.5 block text-[15px] leading-snug">{text}</span>
        <span className="text-muted-foreground mt-1 block text-[13px]">
          {meta}
        </span>
      </span>
    </button>
  );
}

/** After a change, says what it did, then gets out of the way. */
function ChangeToast() {
  const change = useDataPanel((s) => s.lastChange);
  const [hidden, setHidden] = useState<number>();
  useEffect(() => {
    if (!change) return;
    const t = setTimeout(() => setHidden(change.at), 6000);
    return () => clearTimeout(t);
  }, [change]);
  if (!change || hidden === change.at) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center px-4">
      <p
        role="status"
        className="bf-page bg-foreground text-background max-w-md rounded-full px-4 py-2 text-center text-[13px] leading-snug shadow-lg"
      >
        {change.text}
      </p>
    </div>
  );
}
