"use client";
// "Take your data with you" (docs/data-architecture.md, Phase 2): download the
// profile or one app's conversations, copy the profile as text, and bring a
// profile in from another BlankFrame. Profile and conversations are always
// separate files (decision 2.3). The rules are in lib/data/portable.ts.

import { useMemo, useState, type ReactNode } from "react";
import { useDataPanel } from "@/lib/data/panel-store";
import {
  ImportError,
  dateStamp,
  decryptWithPassphrase,
  encryptWithPassphrase,
  exportHistory,
  exportProfile,
  historyMessageCount,
  isEncrypted,
  parseProfileFile,
  planImport,
  profileMarkdown,
  sensitiveCount,
  type Content,
  type ProfileFile,
} from "@/lib/data/portable";
import { Btn } from "../ui";
import { Group, InfoNote, PageIntro, Row, SwitchRow } from "./kit";
import { shownCompartments } from "./log-pages";

const MIN_PASSPHRASE = 8;

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "app";

/** A passphrase typed twice. `value` is set only once both match and it's long enough. */
function usePassphrase() {
  const [first, setFirst] = useState("");
  const [again, setAgain] = useState("");
  const problem =
    first.length < MIN_PASSPHRASE
      ? `At least ${MIN_PASSPHRASE} characters.`
      : first !== again
        ? "The two don't match yet."
        : undefined;
  return {
    value: problem ? undefined : first,
    problem: first || again ? problem : undefined,
    fields: (label: string) => (
      <>
        <Field label={label}>
          <input
            type="password"
            autoComplete="new-password"
            className={input}
            value={first}
            onChange={(e) => setFirst(e.target.value)}
          />
        </Field>
        <Field label="Type it again">
          <input
            type="password"
            autoComplete="new-password"
            className={input}
            value={again}
            onChange={(e) => setAgain(e.target.value)}
          />
        </Field>
      </>
    ),
  };
}

const input =
  "placeholder:text-muted-foreground/60 min-w-0 flex-1 bg-transparent py-2.5 text-right text-[15px] outline-none";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-h-12 items-center gap-3 px-4">
      <span className="w-32 shrink-0 text-[15px]">{label}</span>
      {children}
    </label>
  );
}

function Actions({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-2 px-4 py-3">{children}</div>;
}

async function fileText(
  text: string,
  passphrase: string | undefined,
  content: Content,
) {
  return passphrase ? encryptWithPassphrase(text, passphrase, content) : text;
}

export function PortablePage() {
  const snap = useDataPanel((s) => s.snap);
  const { push, say } = useDataPanel.getState();
  const sensitive = sensitiveCount(snap);
  const [includeSensitive, setIncludeSensitive] = useState(false);
  const [protectProfile, setProtectProfile] = useState(false);
  const profilePass = usePassphrase();

  const apps = shownCompartments(snap).filter((c) =>
    snap.log.messages.some((m) => m.compartment === c.id && !m.deleted),
  );
  const [compartment, setCompartment] = useState(apps[0]?.id ?? "");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  // History holds whole conversations, so a passphrase starts ticked (decision 2.1).
  const [protectHistory, setProtectHistory] = useState(true);
  const historyPass = usePassphrase();
  const [busy, setBusy] = useState<"profile" | "history">();

  const historyOpts = {
    compartment,
    from: from || undefined,
    to: to || undefined,
  };
  const messages = compartment ? historyMessageCount(snap, historyOpts) : 0;
  const app = apps.find((c) => c.id === compartment);

  const saveProfile = async () => {
    setBusy("profile");
    try {
      const pass = protectProfile ? profilePass.value : undefined;
      const text = JSON.stringify(
        exportProfile(snap, { includeSensitive }),
        null,
        2,
      );
      download(
        `blankframe-profile-${dateStamp()}.${pass ? "jwe" : "json"}`,
        await fileText(text, pass, "bf-profile/1"),
        pass ? "application/jose" : "application/json",
      );
      say(
        pass
          ? "Profile downloaded, protected with your passphrase."
          : "Profile downloaded.",
      );
    } finally {
      setBusy(undefined);
    }
  };

  const saveHistory = async () => {
    if (!app) return;
    setBusy("history");
    try {
      const pass = protectHistory ? historyPass.value : undefined;
      download(
        `blankframe-conversations-${slug(app.name)}-${dateStamp()}.${pass ? "jwe" : "ndjson"}`,
        await fileText(exportHistory(snap, historyOpts), pass, "bf-history/1"),
        pass ? "application/jose" : "application/x-ndjson",
      );
      say(
        `${app.name} conversations downloaded${pass ? ", protected with your passphrase" : ""}.`,
      );
    } finally {
      setBusy(undefined);
    }
  };

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(
        profileMarkdown(snap, { includeSensitive }),
      );
      say("Copied. Paste it into any AI assistant to tell it about you.");
    } catch {
      say("Couldn't copy: this browser didn't allow it.");
    }
  };

  return (
    <>
      <PageIntro title="Take your data with you">
        Download a copy, or bring in a profile from another BlankFrame.
      </PageIntro>

      <Group
        title="About you"
        footer="Your profile, preferences and memories. Links to the conversations they came from stay behind."
      >
        {sensitive > 0 && (
          <SwitchRow
            title="Include sensitive items"
            subtitle={`${sensitive} ${sensitive === 1 ? "item is" : "items are"} marked sensitive. They're left out unless you include them.`}
            checked={includeSensitive}
            onChange={setIncludeSensitive}
          />
        )}
        <SwitchRow
          title="Protect with a passphrase"
          subtitle="Off: a plain file you can open and read anywhere."
          checked={protectProfile}
          onChange={setProtectProfile}
        />
        {protectProfile && profilePass.fields("Passphrase")}
        {protectProfile && profilePass.problem && (
          <p className="text-muted-foreground px-4 py-2 text-[13px]">
            {profilePass.problem}
          </p>
        )}
        <Actions>
          <Btn
            variant="primary"
            disabled={
              busy === "profile" || (protectProfile && !profilePass.value)
            }
            onClick={saveProfile}
          >
            {busy === "profile" ? "Protecting…" : "Download profile"}
          </Btn>
          <Btn onClick={copyText}>Copy as text</Btn>
        </Actions>
      </Group>

      <Group
        title="Your conversations"
        footer="One app at a time: its conversations and messages. Not your profile, and not what each app was allowed."
      >
        {apps.length === 0 ? (
          <Row title="No saved conversations yet" />
        ) : (
          <>
            <Field label="App">
              <select
                className={input}
                value={compartment}
                onChange={(e) => setCompartment(e.target.value)}
              >
                {apps.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.removedAt ? " (removed)" : ""}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="From">
              <input
                type="date"
                className={input}
                value={from}
                max={to || undefined}
                onChange={(e) => setFrom(e.target.value)}
              />
            </Field>
            <Field label="To">
              <input
                type="date"
                className={input}
                value={to}
                min={from || undefined}
                onChange={(e) => setTo(e.target.value)}
              />
            </Field>
            <SwitchRow
              title="Protect with a passphrase"
              subtitle="Conversations can say a lot about you, so this starts on."
              checked={protectHistory}
              onChange={setProtectHistory}
            />
            {protectHistory && historyPass.fields("Passphrase")}
            {protectHistory && historyPass.problem && (
              <p className="text-muted-foreground px-4 py-2 text-[13px]">
                {historyPass.problem}
              </p>
            )}
            <Actions>
              <Btn
                variant="primary"
                disabled={
                  busy === "history" ||
                  messages === 0 ||
                  (protectHistory && !historyPass.value)
                }
                onClick={saveHistory}
              >
                {busy === "history"
                  ? "Protecting…"
                  : `Download ${messages} ${messages === 1 ? "message" : "messages"}`}
              </Btn>
            </Actions>
          </>
        )}
      </Group>

      <Group title="Bring in">
        <Row
          title="Bring in a profile"
          subtitle="From a file you downloaded from another BlankFrame. You'll see what's in it first."
          onClick={() => push({ v: "import" })}
          testId="bring-in-profile"
        />
      </Group>

      <InfoNote>
        A passphrase can&apos;t be recovered. If it&apos;s forgotten, nobody can
        open the file, including you.
      </InfoNote>
    </>
  );
}

type Step =
  | { s: "pick"; error?: string }
  | { s: "locked"; name: string; jwe: string; error?: string }
  | { s: "review"; name: string; file: ProfileFile };

export function ImportPage() {
  const snap = useDataPanel((s) => s.snap);
  const importProfile = useDataPanel((s) => s.importProfile);
  const [step, setStep] = useState<Step>({ s: "pick" });
  const [passphrase, setPassphrase] = useState("");
  const [keepSharing, setKeepSharing] = useState(false);
  const [busy, setBusy] = useState(false);

  const read = (name: string, text: string): Step => {
    try {
      return { s: "review", name, file: parseProfileFile(text) };
    } catch (e) {
      return {
        s: "pick",
        error: e instanceof ImportError ? e.message : String(e),
      };
    }
  };

  const choose = async (f: File | undefined) => {
    if (!f) return;
    const text = await f.text();
    setPassphrase("");
    setStep(
      isEncrypted(text)
        ? { s: "locked", name: f.name, jwe: text }
        : read(f.name, text),
    );
  };

  const unlock = async () => {
    if (step.s !== "locked") return;
    setBusy(true);
    try {
      setStep(
        read(step.name, await decryptWithPassphrase(step.jwe, passphrase)),
      );
    } catch (e) {
      setStep({ ...step, error: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  const plan = useMemo(
    () =>
      step.s === "review"
        ? planImport(step.file, snap.vault.records, {
            keepSharing,
            fileName: step.name,
          })
        : undefined,
    [step, snap.vault.records, keepSharing],
  );
  const total = plan ? plan.added.length + plan.updated.length : 0;

  return (
    <>
      <PageIntro title="Bring in a profile">
        Choose a profile file from another BlankFrame. Nothing changes until
        you&apos;ve seen what&apos;s in it.
      </PageIntro>

      {step.s === "pick" && (
        <Group footer={step.error && <span role="alert">{step.error}</span>}>
          <Field label="Profile file">
            <input
              type="file"
              accept=".json,.jwe,application/json"
              aria-label="Profile file"
              className="min-w-0 flex-1 py-2.5 text-[13px]"
              onChange={(e) => void choose(e.target.files?.[0])}
            />
          </Field>
        </Group>
      )}

      {step.s === "locked" && (
        <Group
          title={step.name}
          footer={
            step.error ? (
              <span role="alert">{step.error}</span>
            ) : (
              "This file is protected. Enter the passphrase it was saved with."
            )
          }
        >
          <Field label="Passphrase">
            <input
              type="password"
              autoComplete="off"
              className={input}
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && passphrase) void unlock();
              }}
            />
          </Field>
          <Actions>
            <Btn
              variant="primary"
              disabled={!passphrase || busy}
              onClick={unlock}
            >
              {busy ? "Opening…" : "Open"}
            </Btn>
            <Btn onClick={() => setStep({ s: "pick" })}>
              Choose another file
            </Btn>
          </Actions>
        </Group>
      )}

      {step.s === "review" && plan && (
        <>
          <Group title="What's in it" footer={step.name}>
            <Row
              title="New to this browser"
              value={String(plan.added.length)}
              testId="import-added"
            />
            <Row
              title="Newer than what's here"
              subtitle="They keep the sharing settings you've set here."
              value={String(plan.updated.length)}
              testId="import-updated"
            />
            <Row
              title="Already here, or deleted here"
              subtitle="Left as they are. Nothing you've deleted comes back."
              value={String(plan.unchanged)}
            />
            {plan.damaged > 0 && (
              <Row
                title="Couldn't be read"
                value={String(plan.damaged)}
                tone="danger"
              />
            )}
          </Group>

          {plan.markedShareable > 0 && (
            <Group footer="Suggestions an assistant made always come back for you to review, whatever the file says.">
              <SwitchRow
                title="Keep their sharing settings"
                subtitle={`The file marks ${plan.markedShareable} new ${plan.markedShareable === 1 ? "item" : "items"} as shareable with apps. Off: everything comes in private, and you choose what to share.`}
                checked={keepSharing}
                onChange={setKeepSharing}
              />
            </Group>
          )}

          <div className="flex flex-wrap gap-2 px-1">
            <Btn
              variant="primary"
              disabled={total === 0 || busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await importProfile(plan);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {total === 0
                ? "Nothing to bring in"
                : `Bring in ${total} ${total === 1 ? "item" : "items"}`}
            </Btn>
            <Btn onClick={() => setStep({ s: "pick" })}>
              Choose another file
            </Btn>
          </div>
        </>
      )}

      <InfoNote>
        A file can&apos;t give itself permission to share. Anything new comes in
        private unless you keep the file&apos;s settings, and you can change any
        item later.
      </InfoNote>
    </>
  );
}
