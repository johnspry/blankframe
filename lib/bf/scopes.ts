// Scopes (spec §10.4) and their plain-language descriptions for consent UI.

export type ScopeTiming = "install" | "runtime" | "runtime-every-time";

interface ScopeInfo {
  label: string;
  timing: ScopeTiming;
}

const FIXED: Record<string, ScopeInfo> = {
  openid: {
    label: "Sign you in with your BlankFrame account",
    timing: "install",
  },
  profile: {
    label: "See your name, language, time zone and picture",
    timing: "install",
  },
  email: { label: "See your email address", timing: "install" },
  "context.preferences.read": {
    label: "See all the preferences you've made shareable",
    timing: "install",
  },
  "context.usage.read": {
    label: "See how much you've used this app",
    timing: "install",
  },
  "audio.input": {
    label: "Hear your microphone when you turn it on",
    timing: "runtime",
  },
  "device.camera": { label: "Use your camera", timing: "runtime" },
  "device.location": { label: "See your location", timing: "runtime" },
  "apps.open": { label: "Open your other apps", timing: "install" },
  "handoff.receive": {
    label: "Receive things you send from your other apps",
    timing: "install",
  },
  "payments.request": { label: "Ask you to pay", timing: "runtime-every-time" },
};

export function describeScope(scope: string): ScopeInfo {
  if (FIXED[scope]) return FIXED[scope];
  const [base, param] = scope.split(":");
  if (base === "context.memory.read" && param) {
    return {
      label: `See what you've chosen to share about "${param}"`,
      timing: "runtime",
    };
  }
  if (base === "context.preferences.read" && param) {
    return {
      label: `See your shareable "${param}" preferences`,
      timing: "install",
    };
  }
  return { label: `Unknown permission "${scope}"`, timing: "runtime" };
}

export function isKnownScope(scope: string): boolean {
  return !describeScope(scope).label.startsWith("Unknown permission");
}

/** A runtime scope always needs a frame prompt at the moment of use. */
export function isRuntimeScope(scope: string): boolean {
  return describeScope(scope).timing !== "install";
}

/**
 * Whether a held grant covers a requested scope. A broad grant covers a
 * narrow request (`context.preferences.read` covers
 * `context.preferences.read:accessibility`); the reverse is not true.
 */
export function grantCovers(granted: string, requested: string): boolean {
  if (granted === requested) return true;
  const [gBase, gParam] = granted.split(":");
  const [rBase, rParam] = requested.split(":");
  return (
    gBase === rBase &&
    gParam === undefined &&
    rParam !== undefined &&
    gBase !== "context.memory.read"
  );
}

/**
 * Whether an app declared a scope in its card (install or runtime). A declared
 * broad scope covers a narrow request, by the same rule as grants. Apps can
 * only ever ask for what they declared, which the user saw at install.
 */
export function isDeclared(
  declared: readonly string[],
  requested: string,
): boolean {
  return declared.some((d) => grantCovers(d, requested));
}

/** Memory topics are always narrow: there is no "all memory" scope. */
export function memoryTopicOf(scope: string): string | undefined {
  const [base, topic] = scope.split(":");
  return base === "context.memory.read" ? topic : undefined;
}

export function preferenceGroupOf(scope: string): string | null | undefined {
  const [base, group] = scope.split(":");
  if (base !== "context.preferences.read") return undefined;
  return group ?? null;
}
