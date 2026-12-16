"use client";
// App views: the Level 2 entry frame (the app's whole surface), MCP Apps
// widgets inside the default chat, and A2UI surfaces (spec §7, §8).

import { useEffect, useRef, useState } from "react";
import { MessageProcessor } from "@a2ui/web_core";
import { basicCatalog } from "@a2ui/web_core/catalogs/basic/v1";
import { A2uiSurface } from "@a2ui/react";
import { connectView } from "@/lib/host/bridge-host";
import type { InstalledApp } from "@/lib/host/store";
import { useHost } from "./use-host";

/** Cross-origin app pages: scripts and the app's own origin, nothing of the frame's. */
export const ENTRY_SANDBOX =
  "allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox";
/** srcdoc views (MCP Apps resources): an opaque origin, no same-origin access at all. */
export const SRCDOC_SANDBOX = "allow-scripts allow-forms";

export function EntryFrame({ app }: { app: InstalledApp }) {
  const host = useHost();
  const ref = useRef<HTMLIFrameElement>(null);
  const [load, setLoad] = useState<{ src?: string; srcDoc?: string }>();
  const [error, setError] = useState<string>();
  const appHosted = app.descriptor.mode === "app-hosted";

  useEffect(() => {
    let cancelled = false;
    let teardown: (() => Promise<void>) | undefined;
    void (async () => {
      const iframe = ref.current!;
      let origin: string;
      let next: { src?: string; srcDoc?: string };
      if (appHosted) {
        const entry = app.descriptor.ui.entry!;
        origin = new URL(entry).origin;
        next = { src: entry };
      } else {
        const session = host.session(app);
        await session.connect();
        const res = session.entryResource();
        if (!res) throw new Error("This app has no entry view.");
        const { html } = await session.readUiResource(res.uri);
        origin = "null";
        next = { srcDoc: html };
      }
      if (cancelled) return;
      // Listen before the page loads, so its first message isn't missed.
      teardown = await connectView(host, {
        appId: app.id,
        iframe,
        origin,
        kind: "entry",
      });
      if (cancelled) void teardown();
      else setLoad(next);
    })().catch(
      (e: unknown) =>
        !cancelled && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      cancelled = true;
      void teardown?.();
    };
  }, [host, app, appHosted]);

  return (
    <div className="relative h-full w-full">
      {error && (
        <p
          role="alert"
          className="absolute inset-x-0 top-0 m-4 rounded-md bg-red-100 p-3 text-sm text-red-900"
        >
          {app.descriptor.name} couldn&apos;t load: {error}
        </p>
      )}
      <iframe
        ref={ref}
        title={app.descriptor.name}
        data-app-id={app.id}
        className="h-full w-full border-0 bg-white"
        sandbox={appHosted ? ENTRY_SANDBOX : SRCDOC_SANDBOX}
        allow=""
        referrerPolicy="no-referrer"
        {...load}
      />
    </div>
  );
}

export interface WidgetValue {
  uri: string;
  html: string;
  title?: string;
  toolInput?: Record<string, unknown>;
  toolResult?: unknown;
}

export function WidgetFrame({
  appId,
  value,
}: {
  appId: string;
  value: WidgetValue;
}) {
  const host = useHost();
  const ref = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const [height, setHeight] = useState(280);

  useEffect(() => {
    let cancelled = false;
    let teardown: (() => Promise<void>) | undefined;
    void connectView(host, {
      appId,
      iframe: ref.current!,
      origin: "null",
      kind: "widget",
      toolInput: value.toolInput,
      toolResult: value.toolResult,
      onSize: (s) =>
        s.height && setHeight(Math.min(600, Math.max(60, s.height))),
    }).then((t) => {
      teardown = t;
      if (cancelled) void t();
      else setReady(true);
    });
    return () => {
      cancelled = true;
      void teardown?.();
    };
  }, [host, appId, value]);

  return (
    <iframe
      ref={ref}
      title={value.title ?? "App widget"}
      className="border-border w-full shrink-0 rounded-2xl border bg-white"
      style={{ height }}
      sandbox={SRCDOC_SANDBOX}
      srcDoc={ready ? value.html : undefined}
    />
  );
}

/** Renders A2UI v1.0 messages with the basic catalog, styled by the frame. */
export function A2uiView({ messages }: { messages: unknown[] }) {
  const [processor] = useState(() => {
    const p = new MessageProcessor([basicCatalog]);
    try {
      p.processMessages(messages as never);
    } catch (e) {
      console.warn("A2UI: rejected messages", e);
    }
    return p;
  });
  const [surfaces, setSurfaces] = useState(() =>
    Array.from(processor.model.surfacesMap.values()),
  );
  useEffect(() => {
    const sync = () =>
      setSurfaces(Array.from(processor.model.surfacesMap.values()));
    const a = processor.onSurfaceCreated(sync);
    const b = processor.onSurfaceDeleted(sync);
    return () => {
      a.unsubscribe();
      b.unsubscribe();
    };
  }, [processor]);
  return (
    <div className="a2ui-container shrink-0" data-testid="a2ui">
      {surfaces.map((s) => (
        <A2uiSurface key={s.id} surface={s} />
      ))}
    </div>
  );
}
