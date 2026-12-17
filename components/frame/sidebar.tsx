"use client";
// A faint icon top left opens this overlay: the service on screen, your apps,
// adding apps and settings. Only the frame can draw the icon, so a service can
// always be checked here. Day to day, the agent handles navigation.

import { ChevronRight, PanelLeft, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { displayHost } from "@/lib/bf/lookalike";
import { DEMO_APPS, demoAppId } from "@/lib/host/demo-apps";
import { useDataPanel } from "@/lib/data/panel-store";
import { Btn } from "./ui";
import { useHost, useHostState } from "./use-host";

const heading = "mb-1.5 text-xs font-semibold text-muted-foreground";

export function Sidebar() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label="Open BlankFrame menu"
        data-frame="menu-icon"
        className="absolute top-3 left-3 z-30 grid size-11 place-items-center rounded-lg text-white opacity-50 mix-blend-difference transition-opacity hover:opacity-100 focus-visible:opacity-100"
        onClick={() => setOpen(true)}
      >
        <PanelLeft aria-hidden className="size-5" />
      </button>
      {open && <Panel onClose={() => setOpen(false)} />}
    </>
  );
}

function Panel({ onClose }: { onClose: () => void }) {
  const host = useHost();
  const { apps, activeAppId, account, settings, assistant } = useHostState();
  const [address, setAddress] = useState("");
  const showData = useDataPanel((s) => s.show);
  const ref = useRef<HTMLElement>(null);
  const active = apps.find((a) => a.id === activeAppId);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.querySelector("button")?.focus();
    // A dialog open over the menu takes Escape for itself.
    const onKey = (e: KeyboardEvent) =>
      e.key === "Escape" &&
      !document.querySelector('[data-frame="modal"]') &&
      onClose();
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, [onClose]);

  const demos = DEMO_APPS.filter(
    (d) => !apps.some((a) => a.id === demoAppId(d)),
  );

  return (
    <div className="absolute inset-0 z-40" data-frame="sidebar">
      <button
        type="button"
        aria-label="Close menu"
        tabIndex={-1}
        className="absolute inset-0 w-full cursor-default bg-black/30"
        onClick={onClose}
      />
      <aside
        ref={ref}
        aria-label="BlankFrame menu"
        className="bf-slide bg-background absolute inset-y-0 left-0 flex w-[340px] max-w-[88%] flex-col gap-5 overflow-auto px-4 pt-3 pb-5 shadow-xl"
      >
        <div className="flex items-center justify-between">
          <p className="font-semibold">BlankFrame</p>
          <button
            type="button"
            aria-label="Close menu"
            className="grid size-11 place-items-center"
            onClick={onClose}
          >
            <X aria-hidden className="size-5" />
          </button>
        </div>

        {active && (
          <section aria-label="Open now" data-frame="identity">
            <h2 className={heading}>Open now</h2>
            <p className="font-medium">{active.descriptor.name}</p>
            <code className="text-muted-foreground text-sm">
              {displayHost(active.id).display}
            </code>
            <p className="mt-1 text-sm">
              {active.descriptor.mode === "app-hosted"
                ? "Runs on its own AI"
                : "Runs on your agent"}
            </p>
            <div className="mt-2 flex gap-2">
              <Btn
                onClick={() => {
                  onClose();
                  host.openPanel(active.id);
                }}
              >
                What it can see
              </Btn>
              <Btn onClick={() => void host.closeApp(active.id)}>Close it</Btn>
            </div>
          </section>
        )}

        <section aria-label="Your apps">
          <h2 className={heading}>Your apps</h2>
          {apps.length === 0 && (
            <p className="text-muted-foreground text-sm">No apps yet.</p>
          )}
          <ul>
            {apps.map((a) => (
              <li
                key={a.id}
                className={`flex items-center rounded-lg ${a.id === activeAppId ? "bg-muted" : ""}`}
              >
                <button
                  type="button"
                  aria-current={a.id === activeAppId ? "page" : undefined}
                  className="hover:bg-muted flex min-h-11 min-w-0 flex-1 items-center rounded-lg px-2 text-left text-sm font-medium"
                  onClick={() => {
                    onClose();
                    void host.openApp(a.id);
                  }}
                >
                  {a.descriptor.name}
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${a.descriptor.name}`}
                  title={`Remove ${a.descriptor.name}`}
                  className="text-muted-foreground hover:bg-muted grid size-11 shrink-0 place-items-center rounded-lg hover:text-red-600 focus-visible:outline-2 focus-visible:outline-[var(--bf-accent)]"
                  onClick={() => host.askRemove(a.id)}
                >
                  <Trash2 aria-hidden className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        </section>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!address.trim()) return;
            onClose();
            void host.beginInstall(address.trim());
          }}
        >
          <label htmlFor="bf-add-app" className={`block ${heading}`}>
            Add an app by address
          </label>
          <div className="flex gap-2">
            <input
              id="bf-add-app"
              className="border-border bg-background min-h-11 w-full min-w-0 rounded-lg border px-3 text-sm"
              placeholder="trips.example"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
            <Btn type="submit">Add</Btn>
          </div>
          {demos.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-1" aria-label="Demo apps">
              {demos.map((d) => (
                <li key={d.url}>
                  <Btn
                    variant="ghost"
                    className="text-xs"
                    onClick={() => {
                      onClose();
                      void host.beginInstall(d.url);
                    }}
                  >
                    {d.name}
                  </Btn>
                </li>
              ))}
            </ul>
          )}
        </form>

        <section aria-label="Your data">
          <h2 className={heading}>Your data</h2>
          <button
            type="button"
            className="border-border hover:bg-muted flex min-h-11 w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm"
            onClick={() => {
              onClose();
              showData();
            }}
          >
            <span className="flex-1">
              <span className="block font-medium">
                See and manage your data
              </span>
              <span className="text-muted-foreground block">
                Your profile, memories and app history
              </span>
            </span>
            <ChevronRight
              aria-hidden
              className="text-muted-foreground size-4"
            />
          </button>
        </section>

        <section aria-label="Settings" className="space-y-2 text-sm">
          <h2 className={heading}>Settings</h2>
          <p>
            Your agent&apos;s model:{" "}
            <span className="font-medium">
              {settings.assistantModel === "mock:scripted"
                ? "Scripted demo"
                : settings.assistantModel}
            </span>
          </p>
          <label className="flex min-h-8 items-center gap-2">
            <input
              type="checkbox"
              checked={settings.colorScheme === "dark"}
              onChange={(e) =>
                void host.setSettings({
                  colorScheme: e.target.checked ? "dark" : "light",
                })
              }
            />
            Dark mode
          </label>
          <label className="flex min-h-8 items-center gap-2">
            <input
              type="checkbox"
              checked={settings.analysisEnabled}
              onChange={(e) =>
                void host.setSettings({ analysisEnabled: e.target.checked })
              }
            />
            Let my agent learn from my conversations
          </label>
          <div className="flex items-center justify-between gap-2 pt-1">
            {account ? (
              <Btn
                variant="ghost"
                onClick={() => void host.signOut()}
                aria-label={`Signed in as ${account.name}. Sign out`}
              >
                {account.name}
              </Btn>
            ) : (
              <Btn onClick={() => void host.signIn()}>Sign in</Btn>
            )}
            <a
              href="/docs"
              className="font-medium text-[var(--bf-accent)] hover:underline"
            >
              Developer docs
            </a>
          </div>
        </section>

        {assistant.messages.length > 0 && (
          <details className="text-sm">
            <summary className={`cursor-pointer ${heading}`}>
              Recent with your agent
            </summary>
            <div className="mt-1 space-y-1" data-testid="assistant-log">
              {assistant.messages.slice(-12).map((m, i) => (
                <p
                  key={m.id ?? i}
                  data-role={m.role}
                  className={
                    m.role === "user"
                      ? "font-medium"
                      : "text-muted-foreground whitespace-pre-wrap"
                  }
                >
                  {m.text}
                </p>
              ))}
            </div>
          </details>
        )}
      </aside>
    </div>
  );
}
