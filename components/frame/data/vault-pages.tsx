"use client";
// "About you": the Profile Vault, one level at a time.
// About you → Profile | Preferences | Memories | Suggestions → one item.

import { useState } from "react";
import { useDataPanel } from "@/lib/data/panel-store";
import { appsThatCanSee, resolveSource } from "@/lib/data/ops";
import type {
  PreferenceBody,
  ProfileBody,
  TextBody,
  UserDataSnapshot,
  VaultRecord,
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
  joinNames,
} from "./kit";

const live = (snap: UserDataSnapshot) =>
  snap.vault.records.filter((r) => !r.deleted);
const textOf = (r: VaultRecord) => (r.body as TextBody).text;

/** One short line saying who can see an item. */
function shareLine(snap: UserDataSnapshot, r: VaultRecord): string {
  if (r.policy.sensitivity === "sensitive") return "Sensitive · never shared";
  if (!r.policy.shareable) return "Private";
  const seen = appsThatCanSee(snap, r);
  return seen.length
    ? `Shared with ${joinNames(seen)}`
    : "Shareable · no app has asked";
}

export function VaultPage() {
  const snap = useDataPanel((s) => s.snap);
  const push = useDataPanel((s) => s.push);
  const records = live(snap);
  const profile = records.find((r) => r.kind === "profile") as
    | VaultRecord<ProfileBody>
    | undefined;
  const confirmed = records.filter((r) => r.policy.confirmed);
  const suggestions = records.filter((r) => !r.policy.confirmed).length;
  const prefs = confirmed.filter((r) => r.kind === "preference").length;
  const memories = confirmed.filter((r) => r.kind === "memory").length;

  return (
    <>
      <PageIntro title="About you">
        Who you are, and what you want things to know.
      </PageIntro>
      {suggestions > 0 && (
        <Group>
          <Row
            title={`${suggestions} ${suggestions === 1 ? "suggestion" : "suggestions"} to review`}
            subtitle="Your agent noticed these in your conversations"
            tone="accent"
            onClick={() => push({ v: "suggestions" })}
          />
        </Group>
      )}
      <Group>
        <Row
          title="Profile"
          subtitle={
            profile
              ? [profile.body.name, profile.body.pronouns]
                  .filter(Boolean)
                  .join(" · ")
              : undefined
          }
          onClick={() => push({ v: "profile" })}
        />
        <Row
          title="Preferences"
          value={prefs}
          onClick={() => push({ v: "list", kind: "preference" })}
        />
        <Row
          title="Memories"
          value={memories}
          onClick={() => push({ v: "list", kind: "memory" })}
        />
      </Group>
      <InfoNote>
        This is the <strong>Profile Vault</strong>. Every item here is one small
        record that you control, and apps see an item only if you allow it.
      </InfoNote>
    </>
  );
}

export function ProfilePage() {
  const snap = useDataPanel((s) => s.snap);
  const setField = useDataPanel((s) => s.setProfileField);
  const setShareable = useDataPanel((s) => s.setShareable);
  const record = live(snap).find((r) => r.kind === "profile") as
    | VaultRecord<ProfileBody>
    | undefined;
  if (!record) return null;
  const fields: {
    key: keyof ProfileBody;
    label: string;
    placeholder: string;
  }[] = [
    { key: "name", label: "Name", placeholder: "Your name" },
    { key: "pronouns", label: "Pronouns", placeholder: "Optional" },
    { key: "locale", label: "Language", placeholder: "e.g. en-GB" },
    { key: "zoneinfo", label: "Time zone", placeholder: "e.g. Europe/London" },
  ];
  const seen = appsThatCanSee(snap, record);
  return (
    <>
      <PageIntro title="Profile">
        The basics an app gets when you sign in with BlankFrame.
      </PageIntro>
      <Group
        footer={
          seen.length
            ? `Shared with ${joinNames(seen)}.`
            : "No app can see your profile."
        }
      >
        {fields.map((f) => (
          <label key={f.key} className="flex min-h-12 items-center gap-3 px-4">
            <span className="w-24 shrink-0 text-[15px]">{f.label}</span>
            <input
              key={`${record.rev}-${f.key}`}
              className="placeholder:text-muted-foreground/60 min-w-0 flex-1 bg-transparent py-2.5 text-right text-[15px] outline-none"
              defaultValue={record.body[f.key] ?? ""}
              placeholder={f.placeholder}
              onBlur={(e) => {
                if ((record.body[f.key] ?? "") !== e.target.value.trim())
                  setField(record.id, f.key, e.target.value);
              }}
            />
          </label>
        ))}
      </Group>
      <Group
        footer={
          record.policy.shareable
            ? "Only apps you've allowed to see your profile get it."
            : "No app gets your profile, even ones you've allowed."
        }
      >
        <SwitchRow
          title="Apps can ask for this"
          checked={record.policy.shareable}
          onChange={(v) => void setShareable(record.id, v)}
        />
      </Group>
      <InfoNote>
        These use the standard sign-in field names (OpenID Connect), so any app
        that supports sign-in understands them.
      </InfoNote>
      <RecordPeek record={record} />
    </>
  );
}

export function SuggestionsPage() {
  const snap = useDataPanel((s) => s.snap);
  const { confirm, remove } = useDataPanel.getState();
  const items = live(snap).filter((r) => !r.policy.confirmed);
  return (
    <>
      <PageIntro title="Suggestions">
        Your agent noticed these. Nothing is shared until you say it&apos;s
        right.
      </PageIntro>
      {items.length === 0 && (
        <p className="text-muted-foreground px-1 text-[15px]">All reviewed.</p>
      )}
      <div className="space-y-3">
        {items.map((r) => (
          <div
            key={r.id}
            data-testid="suggestion"
            className="bg-card rounded-xl border p-4"
          >
            <p className="text-[15px] font-medium">{textOf(r)}</p>
            <SourceLine record={r} />
            <div className="mt-3 flex gap-2">
              <Btn variant="primary" onClick={() => confirm(r.id)}>
                That&apos;s right
              </Btn>
              <Btn onClick={() => remove(r.id)}>Not right</Btn>
            </div>
          </div>
        ))}
      </div>
      <InfoNote>
        Suggestions come from your agent reading your conversations. They stay
        private until you confirm them.
      </InfoNote>
    </>
  );
}

export function ListPage({ kind }: { kind: "memory" | "preference" }) {
  const snap = useDataPanel((s) => s.snap);
  const push = useDataPanel((s) => s.push);
  const items = live(snap).filter((r) => r.kind === kind && r.policy.confirmed);
  const groups =
    kind === "preference"
      ? [...new Set(items.map((r) => (r.body as PreferenceBody).group))]
      : [undefined];
  return (
    <>
      <PageIntro title={kind === "memory" ? "Memories" : "Preferences"}>
        {kind === "memory"
          ? "Things your agent remembers about you."
          : "How you like things done."}
      </PageIntro>
      {items.length === 0 && (
        <p className="text-muted-foreground px-1 text-[15px]">Nothing here.</p>
      )}
      {groups.map((g) => (
        <Group key={g ?? "all"} title={g}>
          {items
            .filter(
              (r) => g === undefined || (r.body as PreferenceBody).group === g,
            )
            .map((r) => (
              <Row
                key={r.id}
                testId="vault-item"
                title={textOf(r)}
                subtitle={shareLine(snap, r)}
                onClick={() => push({ v: "item", id: r.id })}
              />
            ))}
        </Group>
      ))}
      <InfoNote>
        {kind === "memory"
          ? "Each memory has labels such as “music” or “travel”. An app asks to see a label, never everything."
          : "Preferences are short statements, grouped by topic."}
      </InfoNote>
    </>
  );
}

export function ItemPage({ id }: { id: string }) {
  const snap = useDataPanel((s) => s.snap);
  const { setShareable, setSensitive, setText, remove } =
    useDataPanel.getState();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const r = live(snap).find((x) => x.id === id);
  if (!r)
    return <p className="text-muted-foreground px-1">This item was deleted.</p>;
  const sensitive = r.policy.sensitivity === "sensitive";
  const seen = appsThatCanSee(snap, r);
  const labels = r.policy.labels.join(", ");

  return (
    <>
      {editing ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            const text = new FormData(e.currentTarget)
              .get("text")
              ?.toString()
              .trim();
            if (text && text !== textOf(r)) setText(r.id, text);
            setEditing(false);
          }}
        >
          <textarea
            name="text"
            aria-label="Edit"
            autoFocus
            defaultValue={textOf(r)}
            maxLength={280}
            rows={3}
            className="bg-card w-full rounded-xl border p-3 text-lg leading-snug"
          />
          <div className="flex gap-2">
            <Btn type="submit" variant="primary">
              Save
            </Btn>
            <Btn onClick={() => setEditing(false)}>Cancel</Btn>
          </div>
        </form>
      ) : (
        <div className="px-1">
          <p className="text-xl leading-snug font-medium">{textOf(r)}</p>
          <button
            type="button"
            className="mt-1 text-sm font-medium text-[var(--bf-accent)] hover:underline"
            onClick={() => setEditing(true)}
          >
            Edit
          </button>
        </div>
      )}

      <Group
        footer={
          sensitive
            ? "Sensitive items are never shared. Only your agent uses them."
            : r.policy.shareable
              ? seen.length
                ? `Shared with ${joinNames(seen)}.`
                : `No app has been allowed to see “${labels}” yet.`
              : "Private. Only your agent uses it."
        }
      >
        <SwitchRow
          title="Apps can ask for this"
          checked={r.policy.shareable && !sensitive}
          disabled={sensitive}
          onChange={(v) => setShareable(r.id, v)}
        />
        <SwitchRow
          title="Sensitive"
          checked={sensitive}
          onChange={(v) => setSensitive(r.id, v)}
        />
      </Group>

      <Group title="Details">
        {r.kind === "memory" && <Row title="Labels" value={labels} />}
        <Row
          title="Added by"
          value={r.provenance.claim === "inferred" ? "Your agent" : "You"}
        />
        <Row title="Added" value={formatDate(r.createdAt)} />
        {r.policy.expiresAt && (
          <Row title="Forgotten on" value={formatDate(r.policy.expiresAt)} />
        )}
        <SourceRow record={r} />
      </Group>

      <Group>
        {confirmDelete ? (
          <div className="space-y-3 p-4">
            <p className="text-[15px]">Delete this for good?</p>
            <div className="flex gap-2">
              <Btn variant="danger" onClick={() => remove(r.id)}>
                Delete
              </Btn>
              <Btn onClick={() => setConfirmDelete(false)}>Cancel</Btn>
            </div>
          </div>
        ) : (
          <Row
            title={r.kind === "memory" ? "Delete memory" : "Delete preference"}
            tone="danger"
            onClick={() => setConfirmDelete(true)}
          />
        )}
      </Group>

      <InfoNote>
        The text is the record&apos;s <strong>body</strong>. Everything else
        here (sharing, sensitivity, labels, where it came from) sits around it,
        and stays the same however memories are stored later.
      </InfoNote>
      <RecordPeek record={r} />
    </>
  );
}

function SourceRow({ record }: { record: VaultRecord }) {
  const snap = useDataPanel((s) => s.snap);
  const push = useDataPanel((s) => s.push);
  const ref = record.provenance.sources?.[0];
  if (!ref) return null;
  const src = resolveSource(snap, ref);
  if (src.status === "deleted")
    return <Row title="From" value="A deleted conversation" />;
  return (
    <Row
      title="From"
      subtitle={`${src.threadTitle ? `“${src.threadTitle}” in ` : ""}${src.compartment.name}`}
      onClick={() =>
        ref.threadId
          ? push({ v: "thread", id: ref.threadId, highlight: ref.messageId })
          : push({ v: "app", compartment: ref.compartment })
      }
    />
  );
}

function SourceLine({ record }: { record: VaultRecord }) {
  const snap = useDataPanel((s) => s.snap);
  const ref = record.provenance.sources?.[0];
  if (!ref) return null;
  const src = resolveSource(snap, ref);
  return (
    <p className="text-muted-foreground mt-1 text-[13px]">
      {src.status === "deleted"
        ? "From a deleted conversation"
        : `From ${src.threadTitle ? `“${src.threadTitle}” in ` : ""}${src.compartment.name}`}
    </p>
  );
}
