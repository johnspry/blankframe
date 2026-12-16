"use client";

import { createContext, useContext, useSyncExternalStore } from "react";
import type { Host, HostState } from "@/lib/host/host";

export const HostContext = createContext<Host | null>(null);

export function useHost(): Host {
  const host = useContext(HostContext);
  if (!host) throw new Error("useHost outside <BlankFrame>");
  return host;
}

export function useHostState(): HostState {
  const host = useHost();
  return useSyncExternalStore(host.subscribe, host.getState, host.getState);
}
