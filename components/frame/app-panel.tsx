"use client";
// What a service can see about you, with a way to turn each thing off, and
// what happens to your conversations with it. Opened from the sidebar.

import { useEffect, useState } from "react";
import { describeScope } from "@/lib/bf/scopes";
import type { Grant } from "@/lib/host/store";
import { Btn, Modal } from "./ui";
import { useHost, useHostState } from "./use-host";

export function AppPanel() {
  const host = useHost();
  const { panelAppId, grantsVersion, apps } = useHostState();
  const app = apps.find((a) => a.id === panelAppId);
  const [grants, setGrants] = useState<Grant[]>([]);

  useEffect(() => {
    if (!panelAppId) return;
    let live = true;
    void host.listGrants(panelAppId).then((g) => {
      if (live) setGrants(g);
    });
    return () => {
      live = false;
    };
  }, [host, panelAppId, grantsVersion]);

  if (!app) return null;
  const d = app.descriptor;

  return (
    <Modal
      title={`What ${d.name} can see`}
      onClose={() => host.openPanel(undefined)}
    >
      <div className="space-y-5">
        {grants.length === 0 ? (
          <p className="text-sm">Nothing about you right now.</p>
        ) : (
          <div>
            <ul className="divide-border divide-y">
              {grants.map((g) => {
                // The title already says "can see", so this reads "Your name…", not "See your name…".
                const label = describeScope(g.scope).label.replace(
                  /^See (\w)/,
                  (_, c: string) => c.toUpperCase(),
                );
                return (
                  <li
                    key={g.scope}
                    className="flex items-center justify-between gap-3 py-2 text-sm"
                  >
                    {label}
                    <Btn
                      className="shrink-0"
                      aria-label={`Turn off: ${label}`}
                      onClick={() => void host.revoke(app.id, g.scope)}
                    >
                      Turn off
                    </Btn>
                  </li>
                );
              })}
            </ul>
            <p className="text-muted-foreground mt-2 text-sm">
              Turning something off stops future sharing. {d.name} keeps
              anything it already has
              {d.dataDeletion ? (
                <>
                  , but you can{" "}
                  <a
                    className="underline"
                    href={d.dataDeletion}
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    ask it to delete your data
                  </a>
                </>
              ) : null}
              .
            </p>
          </div>
        )}

        <fieldset className="space-y-2 text-sm">
          <legend className="mb-2 font-medium">Your conversations</legend>
          <label className="flex items-start gap-2.5">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-[var(--bf-accent)]"
              checked={app.transcriptsEnabled}
              onChange={(e) =>
                void host.setAppOption(app.id, {
                  transcriptsEnabled: e.target.checked,
                  analysisEnabled: e.target.checked && app.analysisEnabled,
                })
              }
            />
            Save them on this device
          </label>
          <label className="flex items-start gap-2.5">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-[var(--bf-accent)]"
              checked={app.analysisEnabled}
              disabled={!app.transcriptsEnabled}
              onChange={(e) =>
                void host.setAppOption(app.id, {
                  analysisEnabled: e.target.checked,
                })
              }
            />
            Let my agent suggest memories from them
          </label>
        </fieldset>
      </div>
    </Modal>
  );
}
