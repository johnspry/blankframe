// State for the "Your data" panel. It reads the real vault and Interaction
// Log through the host, and changes them through the host where other parts
// of BlankFrame need to know (permissions, installed apps). The panel is a
// stack of pages: an overview first, details one level at a time.

import { create } from "zustand";
import type { Host } from "@/lib/host/host";
import * as ops from "./ops";
import type { ImportPlan } from "./portable";
import { ASSISTANT, type Retention, type UserDataSnapshot } from "./records";

export type DataPage =
  | { v: "home" }
  | { v: "vault" }
  | { v: "profile" }
  | { v: "suggestions" }
  | { v: "list"; kind: "memory" | "preference" }
  | { v: "item"; id: string }
  | { v: "log" }
  | { v: "app"; compartment: string }
  | { v: "thread"; id: string; highlight?: string }
  | { v: "audit"; compartment: string }
  | { v: "portable" }
  | { v: "import" };

interface DataPanelState {
  open: boolean;
  stack: DataPage[];
  snap: UserDataSnapshot;
  loaded: boolean;
  /** What the last change did, in plain words. */
  lastChange?: { text: string; at: number };
  bind(host: Host): void;
  reload(): Promise<void>;
  show(): void;
  hide(): void;
  push(page: DataPage): void;
  back(): void;
  confirm(id: string): Promise<void>;
  setShareable(id: string, shareable: boolean): Promise<void>;
  setSensitive(id: string, sensitive: boolean): Promise<void>;
  setText(id: string, text: string): Promise<void>;
  setProfileField(id: string, field: string, value: string): Promise<void>;
  remove(id: string): Promise<void>;
  setRetention(compartment: string, retention: Retention): Promise<void>;
  deleteThread(threadId: string): Promise<void>;
  removeCompartment(compartment: string): Promise<void>;
  revokeGrant(eventId: string): Promise<void>;
  /** Writes a reviewed import (lib/data/portable.ts planImport). */
  importProfile(plan: ImportPlan): Promise<void>;
  /** For screens that do their own work (downloads): says what happened. */
  say(text: string): void;
}

const HOME: DataPage[] = [{ v: "home" }];
const EMPTY: UserDataSnapshot = {
  vault: { records: [] },
  log: { compartments: [], threads: [], messages: [], events: [] },
};

export const useDataPanel = create<DataPanelState>((set, get) => {
  let host: Host | undefined;
  const need = () => {
    if (!host) throw new Error("The data panel isn't connected yet.");
    return host;
  };

  /**
   * Runs a change, reloads, and says what happened. `leave` closes the current
   * page when it showed the thing just removed.
   */
  const run = async (
    change: (h: Host) => Promise<unknown>,
    text: string,
    leave?: (page: DataPage) => boolean,
  ) => {
    try {
      await change(need());
    } catch (e) {
      set({
        lastChange: {
          text: `That didn't work: ${e instanceof Error ? e.message : e}`,
          at: Date.now(),
        },
      });
      return;
    }
    await get().reload();
    set((s) => ({
      lastChange: { text, at: Date.now() },
      stack:
        leave && s.stack.length > 1 && leave(s.stack.at(-1)!)
          ? s.stack.slice(0, -1)
          : s.stack,
    }));
  };

  const edit = (id: string, e: ops.RecordEdit, text: string) =>
    run((h) => h.store.updateRecord(id, e), text);

  return {
    open: false,
    stack: HOME,
    snap: EMPTY,
    loaded: false,
    bind: (h) => {
      host = h;
    },
    reload: async () => {
      if (!host) return;
      set({ snap: await host.store.snapshot(), loaded: true });
    },
    show: () => {
      set({ open: true, stack: HOME, lastChange: undefined });
      void get().reload();
    },
    hide: () => set({ open: false, lastChange: undefined }),
    push: (page) =>
      set((s) => ({ stack: [...s.stack, page], lastChange: undefined })),
    back: () =>
      set((s) => ({
        stack: s.stack.length > 1 ? s.stack.slice(0, -1) : s.stack,
      })),
    confirm: (id) =>
      edit(
        id,
        ops.confirm,
        "Confirmed. It's now a memory you can choose to share.",
      ),
    setShareable: (id, v) =>
      edit(
        id,
        ops.withShareable(v),
        v
          ? "Apps allowed to see this label will get it next time they ask."
          : "No app gets this from now on.",
      ),
    setSensitive: (id, v) =>
      edit(
        id,
        ops.withSensitive(v),
        v
          ? "Marked sensitive. Only your agent can use it."
          : "No longer sensitive. It stays private until you share it.",
      ),
    setText: (id, text) =>
      edit(
        id,
        ops.withText(text),
        "Saved. The record's revision went up by one.",
      ),
    setProfileField: (id, field, value) =>
      edit(id, ops.withProfileField(field, value), "Profile updated."),
    remove: (id) =>
      run(
        (h) => h.store.deleteMemory(id),
        "Deleted. Only a tombstone is kept, so it can't come back from a backup.",
        (p) => p.v === "item" && p.id === id,
      ),
    setRetention: (c, r) =>
      run(
        (h) => h.setRetention(c, r),
        r.kind === "off"
          ? "Saved conversations deleted. New ones won't be saved."
          : r.kind === "days"
            ? `Conversations older than ${r.days} days are removed.`
            : "Conversations are kept until you delete them.",
      ),
    deleteThread: (t) =>
      run(
        (h) => h.deleteThread(t),
        "Conversation deleted. Memories from it stay in About you.",
        (p) => p.v === "thread" && p.id === t,
      ),
    removeCompartment: (id) => {
      const c = get().snap.log.compartments.find((x) => x.id === id);
      const installed = Boolean(c?.install && !c.removedAt);
      return run(
        (h) =>
          installed && c
            ? h.removeApp(c.appId, { deleteTranscripts: true })
            : h.removeHistory(id),
        installed
          ? `${c?.name} removed, with all its history. Memories that came from it stay in About you.`
          : "History removed. Memories that came from it stay in About you.",
        (p) => p.v === "app" && p.compartment === id,
      );
    },
    revokeGrant: (eventId) => {
      const snap = get().snap;
      const g = ops.grantsOf(snap).find((e) => e.id === eventId);
      const c = snap.log.compartments.find((x) => x.id === g?.compartment);
      if (!g || !c || c.appId === ASSISTANT.appId) return Promise.resolve();
      return run(
        (h) => h.revoke(c.appId, g.scope),
        "Turned off. The app gets nothing more.",
      );
    },
    importProfile: (plan) => {
      const n = plan.added.length + plan.updated.length;
      return run(
        async (h) => {
          const written = await h.store.importRecords([
            ...plan.added,
            ...plan.updated,
          ]);
          if (written < n)
            throw new Error(
              `${n - written} of ${n} items changed on this device while you were reviewing. Nothing else was lost; try again to bring the rest in.`,
            );
        },
        plan.added.some((r) => r.policy.shareable)
          ? `Brought in ${n} ${n === 1 ? "item" : "items"}, with the sharing settings you chose to keep.`
          : `Brought in ${n} ${n === 1 ? "item" : "items"}. New ones are private until you share them.`,
        (p) => p.v === "import",
      );
    },
    say: (text) => set({ lastChange: { text, at: Date.now() } }),
  };
});
