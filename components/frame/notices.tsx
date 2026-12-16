"use client";
// Short messages from the frame. Apps can't draw over or hide them.

import { X } from "lucide-react";
import { useHost, useHostState } from "./use-host";

export function Notices() {
  const host = useHost();
  const { notices } = useHostState();
  return (
    <div
      className="fixed top-14 right-4 z-40 flex w-80 max-w-[calc(100%-2rem)] flex-col gap-2"
      aria-live="polite"
    >
      {notices.map((n) => (
        <div
          key={n.id}
          className={`flex items-start gap-2 rounded-lg border p-3 text-sm shadow ${
            n.level === "warning"
              ? "border-amber-400 bg-amber-50 dark:bg-amber-950"
              : n.level === "success"
                ? "border-emerald-400 bg-emerald-50 dark:bg-emerald-950"
                : "border-border bg-background"
          }`}
        >
          <p className="flex-1">
            {n.appName && <span className="font-medium">{n.appName}: </span>}
            {n.text}
          </p>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => host.dismissNotice(n.id)}
          >
            <X aria-hidden className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
