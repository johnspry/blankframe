"use client";
// "Your activity": the Interaction Log, one level at a time.
// Your activity → one app → a conversation | its activity log.

import { useState } from "react";
import { describeScope } from "@/lib/bf/scopes";
import { useDataPanel } from "@/lib/data/panel-store";
import { grantsOf, usageMinutes } from "@/lib/data/ops";
import {
  ASSISTANT,
  type Compartment,
  type InteractionEvent,
  type Retention,
  type UserDataSnapshot,
} from "@/lib/data/records";
import { Btn } from "../ui";
import {
  InfoNote,
  Group,
  PageIntro,
  RecordPeek,
  Row,
  SwitchRow,
  formatDate,
  formatMinutes,
} from "./kit";

function summary(snap: UserDataSnapshot, c: Compartment): string {
  const threads = snap.log.threads.filter((t) => t.compartment === c.id).length;
  const minutes = usageMinutes(snap, c.id);
  const parts = [
    threads
      ? `${threads} ${threads === 1 ? "conversation" : "conversations"}`
      : c.retention.kind === "off"
        ? "Conversations not saved"
        : "No conversations",
  ];
  if (minutes) parts.push(formatMinutes(minutes));
  return parts.join(" · ");
}

const isInstalled = (c: Compartment) => Boolean(c.install && !c.removedAt);

/**
 * Installed apps, removed apps whose history was kept, and the agent. A
 * compartment opened only for a refused request, before any install, isn't shown.
 */
export function shownCompartments(snap: UserDataSnapshot): Compartment[] {
  return snap.log.compartments.filter(
    (c) => c.appId === ASSISTANT.appId || isInstalled(c) || c.removedAt,
  );
}

export function LogPage() {
  const snap = useDataPanel((s) => s.snap);
  const push = useDataPanel((s) => s.push);
  const shown = shownCompartments(snap).sort((a, b) =>
    a.installedAt.localeCompare(b.installedAt),
  );
  const apps = shown.filter(isInstalled);
  const removed = shown.filter((c) => c.removedAt);
  const agent = shown.find((c) => c.appId === ASSISTANT.appId);
  const row = (c: Compartment) => (
    <Row
      key={c.id}
      testId="compartment"
      title={c.name}
      subtitle={summary(snap, c)}
      onClick={() => push({ v: "app", compartment: c.id })}
    />
  );
  return (
    <>
      <PageIntro title="Your activity">
        What you&apos;ve done in each app, kept on this device.
      </PageIntro>
      <Group
        title="Apps"
        footer={
          apps.length ? undefined : "Add an app and its history starts here."
        }
      >
        {apps.length === 0 && <Row title="No apps yet" />}
        {apps.map(row)}
      </Group>
      {removed.length > 0 && (
        <Group
          title="Removed apps"
          footer="You kept their history when you removed them."
        >
          {removed.map(row)}
        </Group>
      )}
      {agent && (
        <Group>
          <Row
            title="Your agent"
            subtitle={summary(snap, agent)}
            onClick={() => push({ v: "app", compartment: agent.id })}
          />
        </Group>
      )}
      <InfoNote>
        This is the <strong>Interaction Log</strong>. Each app gets its own{" "}
        <strong>compartment</strong>, and removing an app&apos;s history removes
        its compartment in one go.
      </InfoNote>
    </>
  );
}

const RETENTION: { value: string; label: string; r: Retention }[] = [
  { value: "forever", label: "Until I delete them", r: { kind: "forever" } },
  { value: "90", label: "90 days", r: { kind: "days", days: 90 } },
  { value: "30", label: "30 days", r: { kind: "days", days: 30 } },
  { value: "off", label: "Don't save", r: { kind: "off" } },
];
const retentionValue = (r: Retention) =>
  r.kind === "days" ? String(r.days) : r.kind;

export function AppPage({ compartment }: { compartment: string }) {
  const snap = useDataPanel((s) => s.snap);
  const { push, setRetention, revokeGrant, removeCompartment } =
    useDataPanel.getState();
  const [confirming, setConfirming] = useState(false);
  const c = snap.log.compartments.find((x) => x.id === compartment);
  if (!c)
    return (
      <p className="text-muted-foreground px-1">This history was removed.</p>
    );
  const isAgent = c.appId === ASSISTANT.appId;
  const installed = isInstalled(c);
  const threads = snap.log.threads.filter((t) => t.compartment === c.id);
  const grants = grantsOf(snap, c.id);
  const auditCount = snap.log.events.filter(
    (e) => e.compartment === c.id && e.kind === "audit",
  ).length;

  return (
    <>
      <PageIntro title={c.name}>
        {isAgent
          ? "Your conversations with BlankFrame itself. No app can see these."
          : c.removedAt
            ? `Removed ${formatDate(c.removedAt)}. You kept its history.`
            : c.appId.replace(/^https?:\/\//, "")}
      </PageIntro>

      <Group title="Conversations">
        {threads.length === 0 && (
          <Row
            title={
              c.retention.kind === "off"
                ? "Not saved for this app"
                : "None saved"
            }
          />
        )}
        {threads.map((t) => (
          <Row
            key={t.id}
            title={t.title}
            value={formatDate(t.createdAt)}
            onClick={() => push({ v: "thread", id: t.id })}
          />
        ))}
        {!c.removedAt && (
          <label className="flex min-h-12 items-center gap-3 px-4">
            <span className="flex-1 text-[15px]">Keep conversations</span>
            <select
              className="text-muted-foreground bg-transparent py-2 text-right text-sm outline-none"
              value={retentionValue(c.retention)}
              onChange={(e) =>
                setRetention(
                  c.id,
                  RETENTION.find((o) => o.value === e.target.value)!.r,
                )
              }
            >
              {RETENTION.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        )}
      </Group>

      {installed && (
        <Group
          title="What it can see"
          footer={
            grants.length
              ? "Turning something off stops future sharing."
              : undefined
          }
        >
          {grants.length === 0 && <Row title="Nothing about you" />}
          {grants.map((g) => (
            <SwitchRow
              key={g.id}
              title={describeScope(g.scope).label.replace(
                /^See (\w)/,
                (_, ch: string) => ch.toUpperCase(),
              )}
              subtitle={`Since ${formatDate(g.grantedAt)}`}
              checked
              onChange={() => revokeGrant(g.id)}
            />
          ))}
        </Group>
      )}

      <Group>
        <Row
          title="Activity log"
          value={auditCount}
          onClick={() => push({ v: "audit", compartment: c.id })}
        />
      </Group>

      {!isAgent && (
        <Group
          footer={`${installed ? "Removes the app, and its" : "Removes its"} conversations, usage, permissions and activity log. Memories that came from it stay in About you.`}
        >
          {confirming ? (
            <div className="space-y-3 p-4">
              <p className="text-[15px]">
                {installed
                  ? `Remove ${c.name} and all its history?`
                  : `Delete all of ${c.name}'s history?`}{" "}
                This can&apos;t be undone.
              </p>
              <div className="flex gap-2">
                <Btn variant="danger" onClick={() => removeCompartment(c.id)}>
                  {installed ? "Remove app and history" : "Delete history"}
                </Btn>
                <Btn onClick={() => setConfirming(false)}>Cancel</Btn>
              </div>
            </div>
          ) : (
            <Row
              title={
                installed
                  ? `Remove ${c.name} and its history`
                  : `Delete ${c.name}'s history`
              }
              tone="danger"
              onClick={() => setConfirming(true)}
            />
          )}
        </Group>
      )}

      <InfoNote>
        {isAgent
          ? "Everything on this page lives in one compartment of its own, apart from every app's."
          : "Everything on this page lives in one compartment for this install, filed under a random id. Adding the app again later starts a new one."}
      </InfoNote>
      <RecordPeek record={c} label="Show the compartment record" />
    </>
  );
}

export function ThreadPage({
  id,
  highlight,
}: {
  id: string;
  highlight?: string;
}) {
  const snap = useDataPanel((s) => s.snap);
  const deleteThread = useDataPanel((s) => s.deleteThread);
  const [confirming, setConfirming] = useState(false);
  const thread = snap.log.threads.find((t) => t.id === id);
  if (!thread)
    return (
      <p className="text-muted-foreground px-1">
        This conversation was deleted.
      </p>
    );
  const c = snap.log.compartments.find((x) => x.id === thread.compartment);
  const messages = snap.log.messages.filter((m) => m.threadId === id);
  return (
    <>
      <PageIntro title={thread.title}>
        {c?.name} · {formatDate(thread.createdAt)}
      </PageIntro>
      <ol className="space-y-2">
        {messages.map((m) => (
          <li
            key={m.id}
            className={`flex ${m.role === "user" ? "justify-end" : ""}`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-[15px] leading-snug ${
                m.role === "user"
                  ? "bg-[color-mix(in_oklch,var(--bf-accent)_14%,transparent)]"
                  : "bg-muted"
              } ${m.id === highlight ? "ring-2 ring-amber-400" : ""}`}
            >
              {m.text}
              {m.id === highlight && (
                <span className="mt-1 block text-xs font-medium text-amber-700 dark:text-amber-300">
                  A memory came from this
                </span>
              )}
            </div>
          </li>
        ))}
      </ol>
      <Group>
        {confirming ? (
          <div className="space-y-3 p-4">
            <p className="text-[15px]">Delete this conversation?</p>
            <div className="flex gap-2">
              <Btn variant="danger" onClick={() => deleteThread(id)}>
                Delete
              </Btn>
              <Btn onClick={() => setConfirming(false)}>Cancel</Btn>
            </div>
          </div>
        ) : (
          <Row
            title="Delete conversation"
            tone="danger"
            onClick={() => setConfirming(true)}
          />
        )}
      </Group>
    </>
  );
}

export function AuditPage({ compartment }: { compartment: string }) {
  const snap = useDataPanel((s) => s.snap);
  const c = snap.log.compartments.find((x) => x.id === compartment);
  const audit = snap.log.events
    .filter(
      (e): e is Extract<InteractionEvent, { kind: "audit" }> =>
        e.compartment === compartment && e.kind === "audit",
    )
    .sort((a, b) => (a.at < b.at ? 1 : -1));
  return (
    <>
      <PageIntro title="Activity log">
        {c
          ? `Everything ${c.appId === ASSISTANT.appId ? "your agent" : c.name} was given, or asked for.`
          : undefined}
      </PageIntro>
      <Group>
        {audit.map((e) => (
          <Row key={e.id} title={describeAudit(e)} value={formatDate(e.at)} />
        ))}
      </Group>
      <InfoNote>
        The log can only be added to. It&apos;s removed along with the
        app&apos;s history.
      </InfoNote>
    </>
  );
}

function describeAudit(
  e: Extract<InteractionEvent, { kind: "audit" }>,
): string {
  const scope = e.scope
    ? describeScope(e.scope)
        .label.replace(/^See /, "")
        .replace(/^(\w)/, (ch) => ch.toLowerCase())
    : "";
  switch (e.action) {
    case "install":
      return "Added";
    case "remove":
      return "Removed, history kept";
    case "grant":
      return `You allowed ${scope}`;
    case "revoke":
      return `You turned off ${scope}`;
    case "deny":
      return `You said no to ${scope}`;
    case "context-delivery":
      return `Was sent ${scope}${e.detail ? ` (${e.detail})` : ""}`;
    case "audio-start":
      return "Microphone on";
    case "audio-stop":
      return "Microphone off";
    case "handoff":
      return e.detail ?? "Sent something to another app";
    case "analysis":
      return "Read conversations to suggest memories";
  }
}
