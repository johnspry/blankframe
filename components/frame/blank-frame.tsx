"use client";
// The BlankFrame frame. There are no tabs and no dashboard: a service fills the
// screen, and the frame adds only the input bar and a faint menu icon.

import { useEffect, useState } from "react";
import { accentColor, DISSOLVE_MS, Host } from "@/lib/host/host";
import type { InstalledApp } from "@/lib/host/store";
import { AppPanel } from "./app-panel";
import { DataPanel } from "./data/data-panel";
import { DemoToggle, LevelBadge } from "./demo-guide";
import { InputBar } from "./input-bar";
import { Notices } from "./notices";
import { Sidebar } from "./sidebar";
import { DefaultChat } from "./default-chat";
import {
  ConsentDialog,
  HandoffDialog,
  InstallDialog,
  RemoveDialog,
} from "./dialogs";
import { HostContext, useHostState } from "./use-host";
import { EntryFrame } from "./views";

export function BlankFrame() {
  const [host] = useState(
    () => new Host(typeof window === "undefined" ? "" : window.location.origin),
  );
  const [error, setError] = useState<string>();
  useEffect(() => {
    host
      .init()
      .then(() => {
        // Links like /demo?install=localhost:5101 (from the developer docs) open the
        // install review. Nothing is added until the person confirms.
        const url = new URL(window.location.href);
        const address = url.searchParams.get("install");
        if (!address) return;
        url.searchParams.delete("install");
        window.history.replaceState(null, "", url);
        void host.beginInstall(address);
      })
      .catch((e: unknown) =>
        setError(e instanceof Error ? e.message : String(e)),
      );
  }, [host]);
  if (error) return <p role="alert">BlankFrame couldn&apos;t start: {error}</p>;
  return (
    <HostContext.Provider value={host}>
      <Frame />
    </HostContext.Provider>
  );
}

function Frame() {
  const { ready, settings } = useHostState();
  if (!ready)
    return (
      <div className="text-muted-foreground grid h-dvh place-items-center">
        Starting…
      </div>
    );
  return (
    <div
      className={`${settings.colorScheme === "dark" ? "dark" : ""} bg-background text-foreground relative h-dvh overflow-hidden`}
      style={{
        ["--bf-accent" as string]: accentColor(settings.accent),
        fontSize: `${settings.textScale * 100}%`,
      }}
      data-reduced-motion={settings.reducedMotion || undefined}
    >
      <Stage />
      <LevelBadge />
      <DemoToggle />
      <Notices />
      <InputBar />
      <Sidebar />
      <InstallDialog />
      <AppPanel />
      <RemoveDialog />
      <HandoffDialog />
      <ConsentDialog />
      <DataPanel />
    </div>
  );
}

/**
 * Whichever service is active fills the screen. Open services stay mounted so
 * they keep their state; changing service dissolves one into the next, with no reload.
 */
function Stage() {
  const { apps, openAppIds, activeAppId, settings } = useHostState();
  const [shown, setShown] = useState(activeAppId);
  const [leaving, setLeaving] = useState<string>();

  if (shown !== activeAppId) {
    setShown(activeAppId);
    const still =
      settings.reducedMotion ||
      (typeof matchMedia === "function" &&
        matchMedia("(prefers-reduced-motion: reduce)").matches);
    setLeaving(still ? undefined : shown);
  }
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => setLeaving(undefined), DISSOLVE_MS);
    return () => clearTimeout(t);
  }, [leaving]);

  return (
    <main className="absolute inset-0">
      {openAppIds.map((id) => {
        const app = apps.find((a) => a.id === id);
        if (!app) return null;
        const active = id === activeAppId;
        const dissolving = id === leaving && !active;
        return (
          <section
            key={id}
            hidden={!active && !dissolving}
            inert={!active}
            className={`absolute inset-0 ${active ? "bf-emerge" : dissolving ? "bf-dissolve" : ""}`}
            aria-label={app.descriptor.name}
          >
            <AppSurface app={app} />
          </section>
        );
      })}
    </main>
  );
}

function AppSurface({ app }: { app: InstalledApp }) {
  return app.descriptor.level === 2 ? (
    <EntryFrame app={app} />
  ) : (
    <DefaultChat app={app} />
  );
}
