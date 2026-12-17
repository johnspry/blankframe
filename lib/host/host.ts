// The BlankFrame host (client-side). Owns the store, grants, relay, app
// sessions, consent, audio, handoff and the BlankFrame assistant, and exposes
// one immutable state snapshot for the frame UI.

import {
  sanitiseInputConfig,
  type InputBarConfig,
} from "@/lib/bf/input-config";
import type { ServiceInput } from "@/lib/bf/bridge";
import { routeInput, type Route } from "./router";
import type { AgentRunParams, HandoffOfferParams } from "@/lib/bf/bridge";
import {
  envelopeFor,
  isShareable,
  type MemoryItem,
  type UserData,
} from "@/lib/bf/context";
import { appOrigins, type AppDescriptor } from "@/lib/bf/manifest";
import {
  describeScope,
  grantCovers,
  isDeclared,
  isRuntimeScope,
} from "@/lib/bf/scopes";
import { runAnalysis } from "./analysis";
import { runAssistant } from "./assistant";
import { AudioCapture } from "./audio-capture";
import { GrantManager, PromptLimiter } from "./grants";
import { discover, preview, type InstallPreview } from "./install";
import { DEMO_APPS, PREINSTALL_DEMO_APPS, PREINSTALLED } from "./demo-apps";
import { Relay, type RelayEvent } from "./relay/relay";
import { EventType, newId } from "./relay/events";
import { AppSession } from "./session";
import { ASSISTANT, SCHEMA, type Retention } from "@/lib/data/records";
import { createRecord } from "@/lib/data/ops";
import {
  HostStore,
  type AssistantMessage,
  type Grant,
  type InstalledApp,
  type Settings,
} from "./store";

export interface Account {
  id: string;
  name: string;
}

export interface ConsentItem {
  scope: string;
  label: string;
  /** The exact data that would be shared, when the scope carries data. */
  preview?: string;
}

export interface ConsentRequest {
  id: string;
  appId: string;
  appName: string;
  origin: string;
  reason?: string;
  items: ConsentItem[];
}

export type ConsentDecision = "once" | "session" | "until-revoked" | "deny";

export interface HandoffReview {
  id: string;
  fromAppId: string;
  fromName: string;
  title: string;
  text: string;
  data?: unknown;
  candidates: { appId: string; name: string; origin: string }[];
  toAppId?: string;
}

export interface Notice {
  id: string;
  appId?: string;
  appName?: string;
  text: string;
  level: "info" | "success" | "warning";
}

export interface MicState {
  appId: string;
  appName: string;
  level: number;
  paused: boolean;
}

export interface HostState {
  ready: boolean;
  account?: Account;
  apps: InstalledApp[];
  openAppIds: string[];
  activeAppId?: string;
  settings: Settings;
  consent?: ConsentRequest;
  handoff?: HandoffReview;
  install?: {
    input: string;
    status: "loading" | "ready" | "error";
    preview?: InstallPreview;
    error?: string;
  };
  notices: Notice[];
  mic?: MicState;
  assistant: {
    messages: AssistantMessage[];
    busy: boolean;
    replyHidden?: boolean;
  };
  /** How each service has asked for the input bar to look, at runtime. */
  inputConfig: Record<string, InputBarConfig>;
  /** Messages from the input bar waiting for a frame-drawn chat to pick them up. */
  chatInputs: Record<string, ServiceInput[] | undefined>;
  panelAppId?: string;
  /** The app waiting for the person to confirm removing it. */
  removeAppId?: string;
  /** Deep-link intents waiting for an app's UI to pick them up. */
  intents: Record<string, string | undefined>;
  /** Bumped whenever grants change, so panels re-read them. */
  grantsVersion: number;
}

/** What a connected app view can receive from the host. */
export interface ViewHandle {
  appId: string;
  hostContextChanged(): void;
  grantsChanged(scopes: string[]): void;
  kind: "entry" | "widget";
  intent(text: string): void;
  input(input: ServiceInput): void;
  audioTranscript(t: {
    role: "user" | "assistant";
    text: string;
    final: boolean;
  }): void;
}

/** How long one service takes to dissolve into the next. Matches `.bf-dissolve` in globals.css. */
export const DISSOLVE_MS = 800;
/** The pause between closing the handoff dialog and switching apps. */
const HANDOFF_PAUSE_MS = 350;

const MOCK_ACCOUNT: Account = { id: "acct_mock_sam", name: "Sam" };

const ACCENTS: Record<string, string> = {
  blue: "oklch(0.55 0.2 260)",
  pink: "oklch(0.68 0.21 350)",
  green: "oklch(0.6 0.17 150)",
  purple: "oklch(0.55 0.22 300)",
  orange: "oklch(0.7 0.18 55)",
  red: "oklch(0.6 0.22 25)",
  teal: "oklch(0.6 0.12 195)",
};

export function accentColor(accent: string) {
  return ACCENTS[accent] ?? ACCENTS.blue;
}

export class Host {
  private state: HostState;
  private listeners = new Set<() => void>();
  store!: HostStore;
  grants!: GrantManager;
  relay!: Relay;
  private limiter = new PromptLimiter();
  private sessions = new Map<string, AppSession>();
  private views = new Map<string, Set<ViewHandle>>();
  private waitingInput = new Map<string, ServiceInput[]>();
  private consentResolvers = new Map<
    string,
    (d: Record<string, ConsentDecision>) => void
  >();
  private tokens = new Map<
    string,
    { token: string; expiresAt: number; scopes: string }
  >();
  private capture?: AudioCapture;
  private activeSince?: number;

  constructor(private origin: string) {
    this.state = {
      ready: false,
      apps: [],
      openAppIds: [],
      settings: {} as Settings,
      notices: [],
      assistant: { messages: [], busy: false },
      inputConfig: {},
      chatInputs: {},
      intents: {},
      grantsVersion: 0,
    };
  }

  // ---- state plumbing ------------------------------------------------------
  getState = () => this.state;
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  private set(patch: Partial<HostState>) {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) fn();
  }

  private starting?: Promise<void>;

  /** Safe to call more than once (React runs effects twice in development): it starts once. */
  init(dbName?: string): Promise<void> {
    this.starting ??= this.start(dbName);
    return this.starting;
  }

  private async start(dbName?: string) {
    this.store = await HostStore.open(dbName);
    this.grants = new GrantManager(this.store);
    await this.grants.clearSessionGrants();
    this.relay = new Relay({
      store: this.store,
      grants: this.grants,
      getUserData: () => this.userData(),
      getToken: (app) => this.token(app),
      runBrowserHosted: (app, input, signal) =>
        this.session(app).run(input, signal),
      runOpeningTool: (app, tool, input, signal) =>
        this.session(app).runOpeningTool(tool, input, signal),
    });
    // "Keep N days" holds in a tab left open, not only at start-up.
    if (typeof window !== "undefined")
      setInterval(
        () => void this.store.history.prune().catch(() => {}),
        10 * 60_000,
      );
    this.grants.onChange((appId, scopes) => {
      this.tokens.delete(appId);
      this.set({ grantsVersion: this.state.grantsVersion + 1 });
      for (const v of this.views.get(appId) ?? []) v.grantsChanged(scopes);
    });
    await this.seedIfEmpty();
    const account = await this.store.getKv<Account>("account");
    this.set({
      ready: true,
      account,
      apps: await this.store.listApps(),
      settings: await this.store.getSettings(),
      assistant: {
        messages: await this.store.listAssistantMessages(),
        busy: false,
        replyHidden: true,
      },
    });
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", () => this.onVisibility());
    }
    void this.refreshAppearance();
    void this.preinstallDemoApps();
  }

  /**
   * On the hosted demo, the main services come already added, once: a visitor who
   * removes one doesn't get it back. Nothing is granted, so each service still
   * asks before it gets anything (the same as unticking everything at install).
   *
   * After a quiet spell the demo machine is just starting, and its services can
   * take a few seconds to answer, so one that fails is tried again for about half
   * a minute. Each app is remembered once added, so a later visit only tries the
   * ones still missing, never one the visitor has since removed.
   */
  private async preinstallDemoApps() {
    if (!PREINSTALL_DEMO_APPS) return;
    const stored = await this.store.getKv("demoAppsAdded");
    if (stored === true) return;
    const done = new Set<string>(Array.isArray(stored) ? stored : []);
    let pending = DEMO_APPS.filter(
      (a) => PREINSTALLED.includes(a.name) && !done.has(a.name),
    );
    for (const wait of [0, 1000, 2000, 4000, 8000, 8000, 8000]) {
      if (!pending.length) break;
      if (wait) await new Promise((r) => setTimeout(r, wait));
      const failed: typeof pending = [];
      for (const d of pending) {
        if (await this.preinstallDemoApp(d)) done.add(d.name);
        else failed.push(d);
      }
      pending = failed;
      await this.store.setKv(
        "demoAppsAdded",
        pending.length ? [...done] : true,
      );
      this.set({ apps: await this.store.listApps() });
    }
  }

  /** Adds one demo app with nothing granted. False if it can't be added right now. */
  private async preinstallDemoApp(d: { url: string }): Promise<boolean> {
    try {
      const p = await preview(d.url, {
        hostOrigin: this.origin,
        installedOrigins: [],
        inspect: async (url) => {
          const r = await fetch(`/api/inspect?url=${encodeURIComponent(url)}`);
          return (await r.json()) as { csp: string | null } | { error: string };
        },
      });
      // A demo service never has blockers on purpose: one here is a half-started
      // service (its key not answering yet, say), so it's tried again too.
      if (p.blockers.length) return false;
      if (
        !(await this.store.listApps()).some((a) => a.id === p.descriptor.id)
      ) {
        await this.store.putApp({
          id: p.descriptor.id,
          descriptor: p.descriptor,
          installedAt: new Date().toISOString(),
          transcriptsEnabled: true,
          analysisEnabled: false,
          signature: p.signature,
          installSubject: crypto.randomUUID(),
        });
        await this.store.appendAudit({
          appId: p.descriptor.id,
          kind: "install",
          detail: `added with the demo, nothing granted; ${p.descriptor.mode}, level ${p.descriptor.level}`,
        });
      }
      return true;
    } catch {
      // Unreachable right now (a cold start, say).
      return false;
    }
  }

  /** Picks up how installed services now look. Only appearance: anything they can access still needs the install review. */
  private async refreshAppearance() {
    for (const app of this.state.apps) {
      try {
        const { ui } = await discover(app.id);
        const current = this.app(app.id);
        if (!current) continue;
        // Only the look changes; the saving setting may have changed since `current` was read.
        await this.store.putApp(
          {
            ...current,
            descriptor: {
              ...current.descriptor,
              ui: {
                ...current.descriptor.ui,
                input: ui.input,
                page: ui.page,
                opening: ui.opening,
                openingTool: ui.openingTool,
              },
            },
          },
          { transcripts: "keep" },
        );
      } catch {
        // Unreachable right now. It keeps the look it had.
      }
    }
    this.set({ apps: await this.store.listApps() });
  }

  /** Demo data for the mock phase, so sharing has something to share. */
  private async seedIfEmpty() {
    if (await this.store.getKv("seeded")) return;
    const now = new Date().toISOString();
    await this.store.setProfile({
      name: "Sam",
      pronouns: "they/them",
      locale: "en-GB",
      timeZone: "Europe/London",
      email: "sam@example.com",
    });
    const mem: MemoryItem[] = [
      {
        id: "mem_music_1",
        topic: "music",
        text: "Prefers deep house around 122 BPM for late-night sets.",
        source: "user-stated",
        updatedAt: now,
        shareable: true,
        confirmed: true,
      },
      {
        id: "mem_travel_1",
        topic: "travel",
        text: "Prefers window seats on trains.",
        source: "user-stated",
        updatedAt: now,
        shareable: true,
        confirmed: true,
      },
      {
        id: "mem_private_1",
        topic: "general",
        text: "Is learning Japanese.",
        source: "user-stated",
        updatedAt: now,
        shareable: false,
        confirmed: true,
      },
    ];
    for (const m of mem) await this.store.putMemory(m);
    await this.store.putPreference({
      id: "pref_a11y_1",
      group: "accessibility",
      text: "Prefers reduced motion.",
      source: "user-stated",
      updatedAt: now,
      shareable: true,
    });
    await this.store.putPreference({
      id: "pref_units_1",
      group: "units",
      text: "Uses kilometres.",
      source: "user-stated",
      updatedAt: now,
      shareable: true,
    });
    // Phase 1 envelope features the older shapes can't express, so "Your data" has something to show.
    await this.store.vault.put(
      createRecord({
        id: "mem_health_1",
        kind: "memory",
        schema: SCHEMA.memoryNote,
        body: { text: "Has a sore knee, so prefers routes with fewer stairs." },
        provenance: { claim: "asserted", by: "user", at: now },
        policy: { labels: ["health"], sensitivity: "sensitive" },
      }),
    );
    await this.store.addSuggestedMemory({
      id: "mem_suggest_1",
      topic: "music",
      text: "Enjoys tracks with live vocals.",
      by: "assistant:mock:scripted",
    });
    await this.store.setKv("seeded", true);
  }

  /** What apps may receive, for granted scopes only. Every caller is app-facing. */
  async userData(): Promise<UserData> {
    return {
      profile: await this.store.getShareableProfile(),
      preferences: await this.store.listPreferences(),
      memory: await this.store.listMemory(),
    };
  }

  app(appId: string): InstalledApp | undefined {
    return this.state.apps.find((a) => a.id === appId);
  }

  private requireApp(appId: string): InstalledApp {
    const app = this.app(appId);
    if (!app) throw new Error("That app isn't installed.");
    return app;
  }

  /** Case-insensitive lookup by name or host, for the assistant. */
  findApp(query: string): InstalledApp | undefined {
    const q = query
      .trim()
      .toLowerCase()
      .replace(/^the /, "")
      .replace(/ app$/, "");
    if (!q) return undefined;
    return (
      this.state.apps.find((a) => a.descriptor.name.toLowerCase() === q) ??
      this.state.apps.find(
        (a) =>
          a.descriptor.name.toLowerCase().includes(q) ||
          new URL(a.id).host.includes(q),
      ) ??
      this.state.apps.find((a) => q.includes(a.descriptor.name.toLowerCase()))
    );
  }

  notify(text: string, level: Notice["level"] = "info", appId?: string) {
    const notice: Notice = {
      id: newId("notice"),
      text,
      level,
      appId,
      appName: appId ? this.app(appId)?.descriptor.name : undefined,
    };
    this.set({ notices: [...this.state.notices, notice] });
    setTimeout(() => this.dismissNotice(notice.id), 6000);
  }

  dismissNotice(id: string) {
    this.set({ notices: this.state.notices.filter((n) => n.id !== id) });
  }

  // ---- account -------------------------------------------------------------
  /** Mock sign-in. A real build uses a passkey with the host's identity service. */
  async signIn() {
    await this.store.setKv("account", MOCK_ACCOUNT);
    this.set({ account: MOCK_ACCOUNT });
  }

  async signOut() {
    await this.store.setKv("account", undefined);
    this.tokens.clear();
    this.set({ account: undefined });
  }

  // ---- install / remove ----------------------------------------------------
  async beginInstall(input: string) {
    this.set({ install: { input, status: "loading" } });
    try {
      const p = await preview(input, {
        hostOrigin: this.origin,
        installedOrigins: this.state.apps.map((a) => a.id),
        inspect: async (url) => {
          const r = await fetch(`/api/inspect?url=${encodeURIComponent(url)}`);
          return (await r.json()) as { csp: string | null } | { error: string };
        },
      });
      this.set({ install: { input, status: "ready", preview: p } });
    } catch (e) {
      this.set({
        install: {
          input,
          status: "error",
          error: e instanceof Error ? e.message : String(e),
        },
      });
    }
  }

  cancelInstall() {
    this.set({ install: undefined });
  }

  async confirmInstall(choices: {
    scopes: string[];
    transcriptsEnabled: boolean;
    analysisEnabled: boolean;
  }) {
    const p = this.state.install?.preview;
    if (!p || p.blockers.length)
      throw new Error("This app can't be installed.");
    const d: AppDescriptor = p.descriptor;
    const existing = this.app(d.id);
    const app: InstalledApp = {
      id: d.id,
      descriptor: d,
      installedAt: existing?.installedAt ?? new Date().toISOString(),
      transcriptsEnabled: choices.transcriptsEnabled,
      analysisEnabled: choices.analysisEnabled,
      signature: p.signature,
      installSubject: existing?.installSubject ?? crypto.randomUUID(),
    };
    await this.store.putApp(app);
    await this.store.appendAudit({
      appId: app.id,
      kind: "install",
      detail: `${d.mode}, level ${d.level}`,
    });
    // Install scopes the user left ticked; runtime scopes are never granted here.
    for (const scope of choices.scopes.filter(
      (s) => d.scopes.install.includes(s) && !isRuntimeScope(s),
    )) {
      await this.grants.grant(app.id, scope, { via: "install" });
    }
    this.set({ apps: await this.store.listApps(), install: undefined });
    await this.openApp(app.id);
  }

  async removeApp(appId: string, opts: { deleteTranscripts: boolean }) {
    const app = this.requireApp(appId);
    await this.closeApp(appId);
    await this.grants.revokeAll(appId);
    // Kept history gets a "remove" entry; deleted history takes its audit with it (decision 1.3).
    await this.store.removeApp(appId, opts.deleteTranscripts);
    this.relay.forgetApp(appId);
    this.tokens.delete(appId);
    await this.sessions.get(appId)?.close();
    this.sessions.delete(appId);
    this.set({
      apps: await this.store.listApps(),
      panelAppId: undefined,
      removeAppId: undefined,
    });
    // The app's own iframe storage (its own sign-in) lives on the app's
    // origin; the frame can't clear it, so the remove dialog links to dataDeletion.
    return app;
  }

  async setAppOption(
    appId: string,
    patch: Partial<
      Pick<
        InstalledApp,
        "transcriptsEnabled" | "analysisEnabled" | "modelOverride"
      >
    >,
  ) {
    const app = this.requireApp(appId);
    await this.store.putApp({ ...app, ...patch });
    if (patch.transcriptsEnabled === false) {
      await this.store.deleteAppTranscripts(appId).catch(() => {});
      this.relay.forgetApp(appId);
    }
    this.set({ apps: await this.store.listApps() });
  }

  // ---- open / close / usage ------------------------------------------------
  async openApp(appId: string, intent?: string) {
    this.requireApp(appId);
    this.recordActiveUsage();
    const openAppIds = this.state.openAppIds.includes(appId)
      ? this.state.openAppIds
      : [...this.state.openAppIds, appId];
    this.set({
      openAppIds,
      activeAppId: appId,
      intents: intent
        ? { ...this.state.intents, [appId]: intent }
        : this.state.intents,
    });
    this.activeSince = Date.now();
    if (intent) for (const v of this.views.get(appId) ?? []) v.intent(intent);
  }

  // ---- the input bar ---------------------------------------------------------
  /** Who a message is for. Decided once, on send. */
  route(text: string): Route {
    const active = this.state.activeAppId
      ? this.app(this.state.activeAppId)
      : undefined;
    return routeInput(text, {
      activeAppId: active?.id,
      activeName: active?.descriptor.name,
      appNames: this.state.apps.map((a) => a.descriptor.name),
    });
  }

  /** Hands a routed message to a service: its own page at Level 2, the frame's chat otherwise. */
  deliverInput(appId: string, input: ServiceInput) {
    const app = this.requireApp(appId);
    if (app.descriptor.level !== 2) {
      this.set({
        chatInputs: {
          ...this.state.chatInputs,
          [appId]: [...(this.state.chatInputs[appId] ?? []), input],
        },
      });
      return;
    }
    const entries = [...(this.views.get(appId) ?? [])].filter(
      (v) => v.kind === "entry",
    );
    if (entries.length) for (const v of entries) v.input(input);
    else
      this.waitingInput.set(appId, [
        ...(this.waitingInput.get(appId) ?? []),
        input,
      ]);
  }

  takeChatInputs(appId: string): ServiceInput[] {
    const inputs = this.state.chatInputs[appId] ?? [];
    if (inputs.length)
      this.set({
        chatInputs: { ...this.state.chatInputs, [appId]: undefined },
      });
    return inputs;
  }

  configureInput(appId: string, raw: unknown) {
    this.set({
      inputConfig: {
        ...this.state.inputConfig,
        [appId]: sanitiseInputConfig(raw),
      },
    });
  }

  /** The service's runtime request if it made one, otherwise what its card declares. */
  inputConfigFor(appId: string | undefined): InputBarConfig {
    if (!appId) return {};
    return (
      this.state.inputConfig[appId] ??
      this.app(appId)?.descriptor.ui.input ??
      {}
    );
  }

  takeIntent(appId: string): string | undefined {
    const intent = this.state.intents[appId];
    if (intent)
      this.set({ intents: { ...this.state.intents, [appId]: undefined } });
    return intent;
  }

  async closeApp(appId: string) {
    if (this.state.activeAppId === appId) this.recordActiveUsage();
    this.relay?.cancelApp(appId);
    if (this.state.mic?.appId === appId) await this.stopAudio("frame");
    const others = this.state.openAppIds.filter((id) => id !== appId);
    const activeAppId =
      this.state.activeAppId === appId
        ? others[others.length - 1]
        : this.state.activeAppId;
    // Move on first, so the closing service can dissolve before it's unmounted.
    this.set({ activeAppId });
    if (activeAppId) this.activeSince = Date.now();
    await new Promise((resolve) => setTimeout(resolve, DISSOLVE_MS));
    if (this.state.activeAppId === appId) return; // Reopened meanwhile.
    this.set({
      openAppIds: this.state.openAppIds.filter((id) => id !== appId),
    });
  }

  setActive(appId: string | undefined) {
    this.recordActiveUsage();
    this.set({ activeAppId: appId });
    this.activeSince = appId ? Date.now() : undefined;
  }

  private recordActiveUsage() {
    const appId = this.state.activeAppId;
    if (appId && this.activeSince) {
      const end = Date.now();
      if (end - this.activeSince > 250)
        void this.store.addUsage({ appId, start: this.activeSince, end });
    }
    this.activeSince = undefined;
  }

  private hiddenTimer?: ReturnType<typeof setTimeout>;
  private onVisibility() {
    if (document.visibilityState === "hidden") {
      this.recordActiveUsage();
      const timeout = this.state.settings.hiddenTimeoutSec * 1000;
      this.hiddenTimer = setTimeout(
        () => void this.stopAudio("hidden"),
        timeout,
      );
    } else {
      if (this.hiddenTimer) clearTimeout(this.hiddenTimer);
      if (this.state.activeAppId) this.activeSince = Date.now();
    }
  }

  async usage(appId: string | undefined, days: number) {
    const since = Date.now() - days * 86_400_000;
    const sessions = (await this.store.listUsage(appId)).filter(
      (s) => s.end >= since,
    );
    const extra =
      appId && this.state.activeAppId === appId && this.activeSince
        ? Date.now() - this.activeSince
        : 0;
    const ms =
      sessions.reduce((sum, s) => sum + (s.end - Math.max(s.start, since)), 0) +
      extra;
    return { ms, sessions: sessions.length + (extra ? 1 : 0) };
  }

  // ---- display, panel, settings --------------------------------------------
  openPanel(appId: string | undefined) {
    this.set({ panelAppId: appId });
  }

  askRemove(appId: string | undefined) {
    this.set({ removeAppId: appId });
  }

  async setSettings(patch: Partial<Settings>) {
    const settings = await this.store.setSettings(patch);
    this.set({ settings });
    for (const set of this.views.values())
      for (const v of set) v.hostContextChanged();
  }

  /** MCP Apps HostContext for an app's view (spec §8.2). */
  hostContext(appId: string) {
    const s = this.state.settings;
    const app = this.app(appId);
    const themeAware = app?.descriptor.ui.themeAware ?? false;
    return {
      theme: s.colorScheme,
      displayMode: "inline",
      availableDisplayModes: ["inline"],
      locale: typeof navigator !== "undefined" ? navigator.language : "en",
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      platform: "web",
      userAgent: "blankframe/0.1",
      styles: themeAware
        ? {
            variables: {
              "--color-accent": accentColor(s.accent),
              "--color-ring-primary": accentColor(s.accent),
            },
          }
        : undefined,
      // Accessibility hints (spec §17); apps may use or ignore them.
      "bf/accessibility": {
        reducedMotion: s.reducedMotion,
        textScale: s.textScale,
      },
    };
  }

  // ---- views ---------------------------------------------------------------
  attachView(v: ViewHandle) {
    const set = this.views.get(v.appId) ?? new Set();
    set.add(v);
    this.views.set(v.appId, set);
    if (v.kind === "entry") {
      for (const input of this.waitingInput.get(v.appId) ?? []) v.input(input);
      this.waitingInput.delete(v.appId);
    }
    return () => set.delete(v);
  }

  session(app: InstalledApp): AppSession {
    let s = this.sessions.get(app.id);
    if (!s) {
      s = new AppSession(
        app,
        app.modelOverride ?? this.state.settings.assistantModel,
      );
      this.sessions.set(app.id, s);
    }
    return s;
  }

  // ---- tokens --------------------------------------------------------------
  async token(app: InstalledApp): Promise<string> {
    const scopes = (await this.grants.activeScopes(app.id)).filter((s) =>
      ["openid", "profile", "email"].includes(s),
    );
    const key = scopes.join(" ");
    const cached = this.tokens.get(app.id);
    if (
      cached &&
      cached.scopes === key &&
      cached.expiresAt - 60_000 > Date.now()
    )
      return cached.token;
    const useOidc =
      app.descriptor.auth.oidc !== "none" &&
      scopes.includes("openid") &&
      this.state.account;
    const body = useOidc
      ? {
          kind: "oidc",
          appOrigin: app.id,
          scopes,
          accountId: this.state.account!.id,
        }
      : {
          kind: "install",
          appOrigin: app.id,
          scopes: [],
          installSubject: app.installSubject,
        };
    const res = await fetch("/api/oidc/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error("Couldn't get a token for this app.");
    const { token, expiresAt } = (await res.json()) as {
      token: string;
      expiresAt: number;
    };
    this.tokens.set(app.id, { token, expiresAt, scopes: key });
    return token;
  }

  // ---- agent runs ----------------------------------------------------------
  async *runAgent(
    appId: string,
    params: AgentRunParams,
    signal?: AbortSignal,
  ): AsyncGenerator<RelayEvent> {
    const app = this.requireApp(appId);
    yield* this.relay.run(app, params, signal);
  }

  /** Only the frame's chat can start this, never a service: it isn't on the bridge. */
  async *runOpening(
    appId: string,
    threadId: string,
    signal?: AbortSignal,
  ): AsyncGenerator<RelayEvent> {
    yield* this.relay.opening(this.requireApp(appId), threadId, signal);
  }

  // ---- consent (frame UI, spec §11.1) --------------------------------------
  /** Whether the app's card declared this scope. Nothing undeclared is ever asked for or delivered. */
  declares(appId: string, scope: string): boolean {
    const { install, runtime } = this.requireApp(appId).descriptor.scopes;
    return isDeclared([...install, ...runtime], scope);
  }

  async requestConsent(
    appId: string,
    scopes: string[],
    reason?: string,
  ): Promise<{ granted: string[]; denied: string[] }> {
    const app = this.requireApp(appId);
    // Undeclared scopes are refused without a prompt and without counting as the user's refusal.
    const undeclared = scopes.filter((s) => !this.declares(appId, s));
    const declared = [
      ...new Set(scopes.filter((s) => !undeclared.includes(s))),
    ];
    const held = await this.grants.list(appId);
    const already = declared.filter((s) =>
      held.some((g) => grantCovers(g.scope, s)),
    );
    const toAsk = declared.filter(
      (s) => !already.includes(s) && this.limiter.mayPrompt(appId, s),
    );
    const skipped = [
      ...undeclared,
      ...declared.filter((s) => !already.includes(s) && !toAsk.includes(s)),
    ];
    if (!toAsk.length) return { granted: already, denied: skipped };

    const data = await this.userData();
    const items: ConsentItem[] = toAsk.map((scope) => {
      const env = envelopeFor(scope, data);
      const preview = env?.claims
        ? Object.entries(env.claims)
            .map(([k, v]) => `${k}: ${v}`)
            .join("\n")
        : env?.items?.map((i) => i.text).join("\n");
      return {
        scope,
        label: describeScope(scope).label,
        preview: preview || undefined,
      };
    });
    const request: ConsentRequest = {
      id: newId("consent"),
      appId,
      appName: app.descriptor.name,
      origin: app.id,
      reason,
      items,
    };
    const decisions = await new Promise<Record<string, ConsentDecision>>(
      (resolve) => {
        this.consentResolvers.set(request.id, resolve);
        this.set({ consent: request });
      },
    );
    const granted = [...already];
    const denied = [...skipped];
    for (const scope of toAsk) {
      const d = decisions[scope] ?? "deny";
      if (d === "deny") {
        this.limiter.refuse(appId, scope);
        await this.grants.recordDenial(appId, scope);
        denied.push(scope);
      } else {
        await this.grants.grant(appId, scope, { via: "runtime", duration: d });
        granted.push(scope);
      }
    }
    return { granted, denied };
  }

  resolveConsent(id: string, decisions: Record<string, ConsentDecision>) {
    const resolve = this.consentResolvers.get(id);
    this.consentResolvers.delete(id);
    if (this.state.consent?.id === id) this.set({ consent: undefined });
    resolve?.(decisions);
  }

  /** Re-reads installed apps and the agent's conversation after the "Your data" panel changed them. */
  async reloadHistory() {
    this.set({
      apps: await this.store.listApps(),
      assistant: {
        ...this.state.assistant,
        messages: await this.store.listAssistantMessages(),
      },
    });
  }

  // ---- history changes from the "Your data" panel ---------------------------
  async deleteThread(threadId: string) {
    await this.store.deleteThread(threadId);
    this.relay.forgetThread(threadId);
    await this.reloadHistory();
  }

  async setRetention(compartment: string, retention: Retention) {
    const c = await this.store.compartment(compartment);
    await this.store.setRetention(compartment, retention);
    if (c) this.relay.forgetApp(c.appId);
    await this.reloadHistory();
  }

  /** History that isn't an installed app's: a removed app's, or the agent's. */
  async removeHistory(compartment: string) {
    const c = await this.store.compartment(compartment);
    if (c?.install && !c.removedAt)
      throw new Error("Remove the app to remove its history.");
    await this.store.removeCompartment(compartment);
    if (c) this.relay.forgetApp(c.appId);
    await this.reloadHistory();
  }

  async revoke(appId: string, scope: string) {
    await this.grants.revoke(appId, scope);
    if (scope === "audio.input" && this.state.mic?.appId === appId)
      await this.stopAudio("frame");
  }

  listGrants(appId: string): Promise<Grant[]> {
    return this.grants.list(appId);
  }

  /** `bf/context/get`: granted context for the app's UI, logged as a pull. */
  async contextForView(appId: string) {
    // One-time grants are used up here too, as on an agent run.
    // Only for an installed app, and only scopes it declared, even if an older grant says otherwise.
    if (!this.app(appId)) return [];
    const scopes = (await this.grants.takeForDelivery(appId)).filter(
      (s) =>
        (s === "profile" || s === "email" || s.startsWith("context.")) &&
        this.declares(appId, s),
    );
    const data = await this.userData();
    const out = [];
    for (const scope of scopes) {
      const env = envelopeFor(scope, data);
      if (!env) continue;
      out.push(env);
      await this.store.appendAudit({
        appId,
        kind: "context-delivery",
        scope,
        detail: "pull (bridge)",
      });
    }
    return out;
  }

  // ---- audio (spec §9.2) ---------------------------------------------------
  async startAudio(appId: string, threadId?: string) {
    const app = this.requireApp(appId);
    const stream = app.descriptor.audio?.stream;
    if (!stream || !app.descriptor.audio?.input?.includes("stream"))
      throw new Error("This app doesn't take live audio.");
    if (this.state.mic) await this.stopAudio("frame");
    const { granted } = await this.requestConsent(
      appId,
      ["audio.input"],
      "Use your microphone in this app",
    );
    if (!granted.includes("audio.input"))
      throw new Error("Microphone access wasn't allowed.");
    // An app can only add to its own threads, never another app's or the agent's.
    const owner = threadId ? await this.store.getThread(threadId) : undefined;
    if (owner && owner.appId !== appId)
      throw new Error("That thread belongs to another app.");
    const token = await this.token(app);
    const tid = threadId ?? newId("thread");
    const capture = new AudioCapture(
      {
        url: stream,
        token,
        threadId: tid,
        locale: navigator.language,
        silenceTimeoutSec: this.state.settings.silenceTimeoutSec,
      },
      {
        onLevel: (level) => {
          if (this.state.mic && Math.abs(this.state.mic.level - level) > 0.02)
            this.set({ mic: { ...this.state.mic, level } });
        },
        onTranscript: (t) => {
          for (const v of this.views.get(appId) ?? []) v.audioTranscript(t);
          if (t.final && app.transcriptsEnabled && t.text) {
            const at = new Date().toISOString();
            void (async () => {
              // A voice conversation is a thread like any other, so it shows in Your data.
              const existing = await this.store.getThread(tid);
              await this.store.putThread({
                id: tid,
                appId,
                title: existing?.title ?? "Voice conversation",
                createdAt: existing?.createdAt ?? at,
                updatedAt: at,
                ...(existing?.lastState !== undefined && {
                  lastState: existing.lastState,
                }),
              });
              await this.store.addMessage({
                threadId: tid,
                appId,
                role: t.role,
                text: t.text,
                at,
              });
            })().catch(() => {});
          }
        },
        onStop: (reason) => {
          if (this.capture === capture) {
            this.capture = undefined;
            this.set({ mic: undefined });
            void this.store.appendAudit({
              appId,
              kind: "audio-stop",
              detail: reason,
            });
          }
        },
        onError: (message) => this.notify(message, "warning", appId),
      },
    );
    this.capture = capture;
    this.set({
      mic: { appId, appName: app.descriptor.name, level: 0, paused: false },
    });
    await this.store.appendAudit({
      appId,
      kind: "audio-start",
      detail: "stream",
    });
    try {
      await capture.start();
    } catch (e) {
      await capture.stop("frame");
      throw e;
    }
    return { sessionId: capture.sessionId, threadId: tid };
  }

  async stopAudio(
    reason: "user" | "app" | "frame" | "silence" | "hidden" = "user",
  ) {
    await this.capture?.stop(reason);
  }

  toggleMicPause() {
    if (!this.capture || !this.state.mic) return;
    if (this.state.mic.paused) this.capture.resume();
    else this.capture.pause();
    this.set({ mic: { ...this.state.mic, paused: !this.state.mic.paused } });
  }

  // ---- handoff (spec §12.4) ------------------------------------------------
  async offerHandoff(
    fromAppId: string,
    offer: HandoffOfferParams,
    preferredTo?: string,
  ) {
    const from = this.requireApp(fromAppId);
    const candidates = [];
    for (const a of this.state.apps) {
      if (a.id === fromAppId) continue;
      if (!(await this.grants.has(a.id, "handoff.receive"))) continue;
      const tags = a.descriptor.skills.flatMap((s) =>
        s.tags.map((t) => t.toLowerCase()),
      );
      const matches =
        !offer.targetTags?.length ||
        offer.targetTags.some((t) => tags.includes(t.toLowerCase()));
      if (matches || a.id === preferredTo)
        candidates.push({ appId: a.id, name: a.descriptor.name, origin: a.id });
    }
    if (!candidates.length) {
      this.notify(
        "None of your apps can receive this yet.",
        "warning",
        fromAppId,
      );
      return false;
    }
    const toAppId =
      candidates.find((c) => c.appId === preferredTo)?.appId ??
      candidates[0].appId;
    this.set({
      handoff: {
        id: newId("handoff"),
        fromAppId,
        fromName: from.descriptor.name,
        title: offer.title,
        text: offer.text,
        data: offer.data,
        candidates,
        toAppId,
      },
    });
    return true;
  }

  cancelHandoff() {
    this.set({ handoff: undefined });
  }

  /** The user reviewed exactly what will be sent, possibly edited it, and confirmed. */
  async confirmHandoff(toAppId: string, text: string) {
    const h = this.state.handoff;
    if (!h || !h.candidates.some((c) => c.appId === toAppId))
      throw new Error("No handoff to send.");
    this.set({ handoff: undefined });
    await this.store.appendAudit({
      appId: toAppId,
      kind: "handoff",
      detail: `from ${h.fromAppId}: ${h.title}`,
    });
    // Let the dialog go first, so the switch to the other app is seen as it dissolves.
    await new Promise((resolve) => setTimeout(resolve, HANDOFF_PAUSE_MS));
    await this.openApp(toAppId);
    const threadId = newId("thread");
    for await (const _ of this.relay.run(this.requireApp(toAppId), {
      threadId,
      messages: [{ role: "user", content: text }],
      forwardedProps: { "bf/handoff": { from: h.fromAppId, title: h.title } },
    })) {
      // Results reach the target's view through its session/bridge.
    }
    this.notify(
      `Sent "${h.title}" to ${this.app(toAppId)?.descriptor.name}.`,
      "success",
      toAppId,
    );
    return threadId;
  }

  /** Most recent assistant message of an app, for assistant-started handoffs. */
  async lastAppOutput(appId: string): Promise<string | undefined> {
    const msgs = (await this.store.listAppMessages(appId)).filter(
      (m) => m.role === "assistant",
    );
    return msgs[msgs.length - 1]?.text;
  }

  // ---- BlankFrame assistant (spec §12) ----------------------------------------
  /** Takes the agent's latest answer off screen. It stays in the sidebar's history. */
  clearReply() {
    if (!this.state.assistant.replyHidden)
      this.set({ assistant: { ...this.state.assistant, replyHidden: true } });
  }

  async assistantSend(text: string) {
    const userMsg: AssistantMessage = {
      role: "user",
      text,
      at: new Date().toISOString(),
    };
    await this.store.addAssistantMessage(userMsg);
    this.set({
      assistant: {
        messages: [...this.state.assistant.messages, userMsg],
        busy: true,
        replyHidden: false,
      },
    });
    const before = this.state.activeAppId;
    let reply: string;
    try {
      reply = await runAssistant(this, text);
    } catch (e) {
      reply = `Sorry, that didn't work: ${e instanceof Error ? e.message : String(e)}`;
    }
    const msg: AssistantMessage = {
      role: "assistant",
      text: reply,
      at: new Date().toISOString(),
    };
    await this.store.addAssistantMessage(msg);
    // If a service or the install review just came up, the screen has already said so.
    const obvious =
      this.state.activeAppId !== before ||
      Boolean(this.state.install || this.state.removeAppId);
    this.set({
      assistant: {
        messages: [...this.state.assistant.messages, msg],
        busy: false,
        replyHidden: obvious,
      },
    });
  }

  // ---- memory --------------------------------------------------------------
  async addMemory(text: string, topic = "general", shareable = false) {
    const item: MemoryItem = {
      id: newId("mem"),
      topic,
      text,
      source: "user-stated",
      updatedAt: new Date().toISOString(),
      shareable,
      confirmed: true,
    };
    await this.store.putMemory(item);
    return item;
  }

  async setMemoryShareable(id: string, shareable: boolean) {
    const items = await this.store.listMemory();
    const item = items.find((m) => m.id === id);
    if (!item) throw new Error("No such memory.");
    // Confirming a derived item is part of making it shareable (spec §12.6).
    await this.store.putMemory({
      ...item,
      shareable,
      confirmed: shareable ? true : item.confirmed,
    });
  }

  async shareableMemory() {
    return (await this.store.listMemory()).filter(isShareable);
  }

  /** Transcript analysis (spec §12.6): the user's model, no tools, candidates only. */
  async analyse() {
    if (!this.state.settings.analysisEnabled) return [];
    // "Keep N days" applies before anything is read.
    await this.store.history.prune();
    const candidates = await runAnalysis(
      this.store,
      this.state.settings.assistantModel,
    );
    for (const c of candidates) {
      await this.store.addSuggestedMemory({
        id: newId("mem"),
        topic: c.topic,
        text: c.text,
        by: `assistant:${this.state.settings.assistantModel}`,
        appId: c.appId,
      });
    }
    if (candidates.length)
      await this.store.appendAudit({
        appId: ASSISTANT.appId,
        kind: "analysis",
        detail: `${candidates.length} candidates`,
      });
    return candidates;
  }

  /** Origins the app is allowed to reach (CSP / navigation). */
  originsFor(appId: string) {
    return appOrigins(this.requireApp(appId).descriptor);
  }
}

export { EventType };
