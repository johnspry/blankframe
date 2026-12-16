// Grants (spec §11.2–11.3). Every change is logged; revocation stops future
// sharing immediately but cannot recall data an app already has.

import { grantCovers } from "@/lib/bf/scopes";
import { DEFAULT_GRANT } from "@/lib/data/records";
import type { Grant, HostStore } from "./store";

type Listener = (appId: string, scopes: string[]) => void;

export class GrantManager {
  private listeners = new Set<Listener>();

  constructor(private store: HostStore) {}

  /** Session grants end when the browser session does. Call once on start-up. */
  async clearSessionGrants() {
    for (const g of await this.store.listGrants()) {
      if (g.duration === "session")
        await this.store.deleteGrant(g.appId, g.scope);
    }
  }

  onChange(fn: Listener) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private async emit(appId: string) {
    const scopes = await this.activeScopes(appId);
    for (const fn of this.listeners) fn(appId, scopes);
  }

  async grant(
    appId: string,
    scope: string,
    opts: {
      duration?: Grant["duration"];
      via: Grant["grantedVia"];
      expiresAt?: string;
    },
  ) {
    await this.store.putGrant({
      appId,
      scope,
      grantedAt: new Date().toISOString(),
      duration: opts.duration ?? DEFAULT_GRANT.duration,
      grantedVia: opts.via,
      expiresAt: opts.expiresAt,
    });
    await this.store.appendAudit({
      appId,
      kind: "grant",
      scope,
      detail: `${opts.duration ?? DEFAULT_GRANT.duration} via ${opts.via}`,
    });
    await this.emit(appId);
  }

  async revoke(appId: string, scope: string) {
    await this.store.deleteGrant(appId, scope);
    await this.store.appendAudit({ appId, kind: "revoke", scope });
    await this.emit(appId);
  }

  async revokeAll(appId: string) {
    for (const g of await this.store.listGrants(appId)) {
      await this.store.deleteGrant(appId, g.scope);
      await this.store.appendAudit({ appId, kind: "revoke", scope: g.scope });
    }
    await this.emit(appId);
  }

  async recordDenial(appId: string, scope: string) {
    await this.store.appendAudit({ appId, kind: "deny", scope });
  }

  /** Active, unexpired grants for an app. */
  async list(appId: string, now = Date.now()): Promise<Grant[]> {
    return (await this.store.listGrants(appId)).filter(
      (g) => !g.expiresAt || Date.parse(g.expiresAt) > now,
    );
  }

  async activeScopes(appId: string): Promise<string[]> {
    return (await this.list(appId)).map((g) => g.scope);
  }

  async has(appId: string, scope: string): Promise<boolean> {
    return (await this.list(appId)).some((g) => grantCovers(g.scope, scope));
  }

  /**
   * Scopes to deliver on this run. One-time grants are used up by being
   * delivered once.
   */
  async takeForDelivery(appId: string): Promise<string[]> {
    const grants = await this.list(appId);
    for (const g of grants.filter((g) => g.duration === "once")) {
      await this.store.deleteGrant(appId, g.scope);
    }
    if (grants.some((g) => g.duration === "once")) await this.emit(appId);
    return grants.map((g) => g.scope);
  }
}

/**
 * Re-prompt limiter (spec §11.1): "Not now" is remembered for the session,
 * and an app can't prompt more than a few times a minute.
 */
export class PromptLimiter {
  private refused = new Set<string>();
  private recent = new Map<string, number[]>();

  constructor(
    private maxPerMinute = 3,
    private now = () => Date.now(),
  ) {}

  refuse(appId: string, scope: string) {
    this.refused.add(`${appId} ${scope}`);
  }

  /** Whether the frame may show a prompt for this scope now. */
  mayPrompt(appId: string, scope: string): boolean {
    if (this.refused.has(`${appId} ${scope}`)) return false;
    const t = this.now();
    const times = (this.recent.get(appId) ?? []).filter((x) => t - x < 60_000);
    if (times.length >= this.maxPerMinute) return false;
    times.push(t);
    this.recent.set(appId, times);
    return true;
  }
}
