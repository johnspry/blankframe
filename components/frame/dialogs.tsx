"use client";
// Frame-drawn dialogs: install, consent and handoff review (spec §11, §12.4,
// §15). Apps can't draw these and can't draw over them.

import { ArrowRight, Bot } from "lucide-react";
import { useState } from "react";
import { displayHost } from "@/lib/bf/lookalike";
import { describeScope, isRuntimeScope } from "@/lib/bf/scopes";
import type { ConsentDecision } from "@/lib/host/host";
import { Btn, Modal } from "./ui";
import { useHost, useHostState } from "./use-host";

export function InstallDialog() {
  const host = useHost();
  const { install } = useHostState();
  if (!install) return null;
  if (install.status === "loading") {
    return (
      <Modal title="Looking up the app…" onClose={() => host.cancelInstall()}>
        <p className="text-muted-foreground text-sm">Reading {install.input}</p>
      </Modal>
    );
  }
  if (install.status === "error" || !install.preview) {
    return (
      <Modal title="Couldn't add this app" onClose={() => host.cancelInstall()}>
        <p className="mb-4 text-sm" role="alert">
          {install.error}
        </p>
        <Btn onClick={() => host.cancelInstall()}>Close</Btn>
      </Modal>
    );
  }
  return <InstallReview />;
}

function InstallReview() {
  const host = useHost();
  const { install, account } = useHostState();
  const p = install!.preview!;
  const d = p.descriptor;
  const installScopes = d.scopes.install.filter((s) => !isRuntimeScope(s));
  // Sign-in needs a BlankFrame account; without one the app gets an anonymous install identity.
  const [ticked, setTicked] = useState<string[]>(
    installScopes.filter((s) => s !== "email" && (s !== "openid" || account)),
  );
  const [busy, setBusy] = useState(false);

  return (
    <Modal title={`Add ${d.name}?`} onClose={() => host.cancelInstall()}>
      <div className="space-y-4">
        <div>
          <code
            className="text-muted-foreground text-sm"
            data-testid="install-origin"
          >
            {displayHost(d.origin).display}
          </code>
          {d.description && <p className="mt-1">{d.description}</p>}
        </div>

        {p.warnings.map((w, i) => (
          <p
            key={i}
            role="alert"
            className="rounded-lg bg-amber-100 p-3 text-sm text-amber-900 dark:bg-amber-900/40 dark:text-amber-200"
          >
            {w.kind === "near-match" &&
              `This looks a lot like ${w.similarTo}, which you already have. Check it's the app you meant.`}
            {w.kind === "confusable" &&
              `This address uses look-alike characters${w.similarTo ? ` (similar to ${w.similarTo})` : ""}.`}
            {w.kind === "punycode" &&
              "This address uses international characters, shown in their ASCII form."}
          </p>
        ))}
        {p.blockers.length > 0 && (
          <div
            role="alert"
            className="rounded-lg bg-red-100 p-3 text-sm text-red-900 dark:bg-red-900/40 dark:text-red-200"
          >
            <p className="font-medium">
              This app can&apos;t be added because it isn&apos;t set up safely.
            </p>
            <details className="mt-1">
              <summary className="cursor-pointer">
                Details for its developer
              </summary>
              <ul className="mt-1 list-disc pl-5">
                {[...p.blockers, ...(p.csp?.problems ?? [])].map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </details>
          </div>
        )}

        <p className="flex items-center gap-2 text-sm">
          <Bot aria-hidden className="text-muted-foreground size-4 shrink-0" />
          {d.mode === "app-hosted"
            ? "Uses its own AI, not your agent"
            : "Uses your AI agent"}
        </p>

        {installScopes.length > 0 ? (
          <fieldset className="space-y-2">
            <legend className="mb-2 font-medium">What it can see and do</legend>
            {installScopes.map((s) => (
              <label key={s} className="flex items-start gap-2.5 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 accent-[var(--bf-accent)]"
                  checked={ticked.includes(s)}
                  disabled={s === "openid" && !account}
                  onChange={(e) =>
                    setTicked(
                      e.target.checked
                        ? [...ticked, s]
                        : ticked.filter((x) => x !== s),
                    )
                  }
                />
                <span>
                  {describeScope(s).label}
                  {s === "openid" && !account && (
                    <span className="text-muted-foreground">
                      {" "}
                      (sign in to BlankFrame first)
                    </span>
                  )}
                </span>
              </label>
            ))}
          </fieldset>
        ) : (
          <p className="text-sm">It won&apos;t see anything about you.</p>
        )}
        {d.scopes.runtime.length > 0 && (
          <div className="text-muted-foreground text-sm">
            <p>It may ask later, and you&apos;ll choose then:</p>
            <ul className="mt-1 list-disc pl-5">
              {d.scopes.runtime.map((s) => (
                <li key={s}>{describeScope(s).label}</li>
              ))}
            </ul>
          </div>
        )}

        <p className="text-muted-foreground text-sm">
          Your conversations are saved on this device. You can change this
          later.
        </p>

        <div className="flex justify-end gap-2 pt-1">
          <Btn onClick={() => host.cancelInstall()}>Cancel</Btn>
          <Btn
            variant="primary"
            disabled={busy || p.blockers.length > 0}
            onClick={async () => {
              setBusy(true);
              try {
                await host.confirmInstall({
                  scopes: ticked,
                  transcriptsEnabled: true,
                  analysisEnabled: false,
                });
              } finally {
                setBusy(false);
              }
            }}
          >
            Add app
          </Btn>
        </div>
      </div>
    </Modal>
  );
}

export function ConsentDialog() {
  const host = useHost();
  const { consent } = useHostState();
  if (!consent) return null;
  const decide = (d: ConsentDecision) =>
    host.resolveConsent(
      consent.id,
      Object.fromEntries(consent.items.map((i) => [i.scope, d])),
    );
  return (
    <Modal title={`${consent.appName} wants to`} onClose={() => decide("deny")}>
      <div className="space-y-4">
        {consent.items.map((i) => (
          <div key={i.scope}>
            <p className="text-lg leading-snug">{i.label}</p>
            {i.preview && (
              <div className="bg-muted mt-3 rounded-xl p-3">
                <p className="text-muted-foreground mb-1 text-xs font-medium">
                  It will see
                </p>
                <p
                  className="text-sm whitespace-pre-wrap"
                  data-testid="consent-preview"
                >
                  {i.preview}
                </p>
              </div>
            )}
          </div>
        ))}
        <p className="text-muted-foreground text-sm">
          {consent.reason && <>{consent.reason} · </>}
          <code>{displayHost(consent.origin).display}</code>
        </p>
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Btn className="mr-auto" onClick={() => decide("deny")}>
            Don&apos;t allow
          </Btn>
          <Btn onClick={() => decide("until-revoked")}>Always allow</Btn>
          <Btn variant="primary" onClick={() => decide("once")}>
            Allow once
          </Btn>
        </div>
      </div>
    </Modal>
  );
}

export function RemoveDialog() {
  const host = useHost();
  const { removeAppId, apps } = useHostState();
  const app = apps.find((a) => a.id === removeAppId);
  if (!app) return null;
  const d = app.descriptor;
  const cancel = () => host.askRemove(undefined);
  return (
    <Modal title={`Remove ${d.name}?`} onClose={cancel}>
      <div className="space-y-4">
        <p>
          It will lose access to everything you&apos;ve shared, and your
          conversations with it will be deleted from this device.
        </p>
        {d.dataDeletion && (
          <p className="text-muted-foreground text-sm">
            {d.name} may keep its own copy.{" "}
            <a
              className="underline"
              href={d.dataDeletion}
              target="_blank"
              rel="noreferrer noopener"
            >
              Ask it to delete your data
            </a>
            .
          </p>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <Btn onClick={cancel}>Keep it</Btn>
          <Btn
            variant="danger"
            onClick={async () => {
              await host.removeApp(app.id, { deleteTranscripts: true });
              host.notify(`Removed ${d.name}.`, "success");
            }}
          >
            Remove
          </Btn>
        </div>
      </div>
    </Modal>
  );
}

export function HandoffDialog() {
  const { handoff } = useHostState();
  if (!handoff) return null;
  return <HandoffReviewDialog key={handoff.id} />;
}

/** A small, recognisable mark for an app: its initial on its own accent colour. */
function AppMark({ appId, name }: { appId: string; name: string }) {
  const host = useHost();
  const theme = host.inputConfigFor(appId).theme;
  return (
    <span className="border-border bg-background inline-flex items-center gap-2 rounded-full border py-1 pr-3 pl-1 text-sm font-medium">
      <span
        aria-hidden
        className="grid size-6 place-items-center rounded-full text-xs font-semibold"
        style={{
          background: theme?.accent ?? "var(--foreground)",
          color: theme?.accentForeground ?? "var(--background)",
        }}
      >
        {name.slice(0, 1)}
      </span>
      {name}
    </span>
  );
}

function HandoffReviewDialog() {
  const host = useHost();
  const h = useHostState().handoff!;
  const [text, setText] = useState(h.text);
  const [to, setTo] = useState(h.toAppId ?? h.candidates[0]?.appId ?? "");
  const target = h.candidates.find((c) => c.appId === to);
  const title = target
    ? `Send “${h.title}” to ${target.name}?`
    : `Send “${h.title}”`;
  return (
    <Modal title={title} onClose={() => host.cancelHandoff()} wide>
      <div className="space-y-5 text-sm">
        {h.candidates.length === 0 ? (
          <p>None of your apps can receive this yet.</p>
        ) : (
          <>
            {/* From one app to another */}
            <div className="flex flex-wrap items-center gap-2">
              <AppMark appId={h.fromAppId} name={h.fromName} />
              <ArrowRight
                aria-hidden
                className="text-muted-foreground size-4"
              />
              {h.candidates.length === 1 ? (
                <AppMark
                  appId={h.candidates[0].appId}
                  name={h.candidates[0].name}
                />
              ) : (
                <div
                  role="radiogroup"
                  aria-label="Send to"
                  className="flex flex-wrap gap-1.5"
                >
                  {h.candidates.map((c) => (
                    <button
                      key={c.appId}
                      type="button"
                      role="radio"
                      aria-checked={c.appId === to}
                      onClick={() => setTo(c.appId)}
                      className={`rounded-full transition-opacity ${c.appId === to ? "" : "opacity-50 hover:opacity-80"}`}
                      title={displayHost(c.origin).display}
                    >
                      <AppMark appId={c.appId} name={c.name} />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <label className="block">
              <span className="mb-2 flex items-baseline justify-between gap-3">
                <span className="font-medium">
                  What {target?.name ?? "it"} will receive
                </span>
                <span className="text-muted-foreground text-xs">
                  Exactly this. You can edit it.
                </span>
              </span>
              <textarea
                aria-label="Handoff text"
                className="bf-bar-input bg-muted max-h-64 min-h-28 w-full rounded-xl px-4 py-3 text-sm leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-[var(--bf-accent)]"
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </label>
            <p className="text-muted-foreground text-xs">
              Only this text goes to {target?.name ?? "the app"}, nothing else
              from {h.fromName}.
            </p>
          </>
        )}
        <div className="flex justify-end gap-2">
          <Btn onClick={() => host.cancelHandoff()}>Cancel</Btn>
          <Btn
            variant="primary"
            disabled={!to || !text.trim()}
            onClick={() => void host.confirmHandoff(to, text)}
          >
            Send{target ? ` to ${target.name}` : ""}
            <ArrowRight aria-hidden className="size-4" />
          </Btn>
        </div>
      </div>
    </Modal>
  );
}
