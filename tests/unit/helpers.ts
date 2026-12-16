import { HostStore, type InstalledApp } from "@/lib/host/store";
import type { AppDescriptor } from "@/lib/bf/manifest";
import type { UserData } from "@/lib/bf/context";

let n = 0;
export const openStore = () => HostStore.open(`test-${Date.now()}-${n++}`);

export function descriptor(over: Partial<AppDescriptor> = {}): AppDescriptor {
  return {
    id: "https://app.example",
    origin: "https://app.example",
    name: "Example",
    description: "",
    version: "1",
    cardUrl: "https://app.example/.well-known/agent-card.json",
    mode: "app-hosted",
    level: 0,
    transport: { kind: "agui", url: "https://app.example/agui" },
    ui: { allowedOrigins: [], themeAware: false, input: {} },
    auth: { oidc: "none", ownAccounts: false },
    models: [],
    scopes: { install: [], runtime: [] },
    skills: [],
    card: {},
    ...over,
  };
}

export function installed(
  over: Partial<InstalledApp> = {},
  d: Partial<AppDescriptor> = {},
): InstalledApp {
  const desc = descriptor(d);
  return {
    id: desc.id,
    descriptor: desc,
    installedAt: new Date().toISOString(),
    transcriptsEnabled: true,
    analysisEnabled: false,
    signature: { status: "unsigned" },
    installSubject: "sub-1",
    ...over,
  };
}

export const userData: UserData = {
  profile: {
    name: "Sam",
    pronouns: "they/them",
    locale: "en-GB",
    timeZone: "Europe/London",
    email: "sam@example.com",
  },
  preferences: [
    {
      id: "p1",
      group: "units",
      text: "Uses kilometres.",
      source: "user-stated",
      updatedAt: "2026-01-01",
      shareable: true,
    },
  ] as never,
  memory: [
    {
      id: "m1",
      topic: "music",
      text: "Likes deep house.",
      source: "user-stated",
      updatedAt: "2026-01-01",
      shareable: true,
      confirmed: true,
    },
    {
      id: "m2",
      topic: "music",
      text: "Secret playlist.",
      source: "user-stated",
      updatedAt: "2026-01-01",
      shareable: false,
      confirmed: true,
    },
    {
      id: "m3",
      topic: "music",
      text: "Derived guess.",
      source: "assistant-derived",
      updatedAt: "2026-01-01",
      shareable: true,
      confirmed: false,
    },
    {
      id: "m4",
      topic: "travel",
      text: "Window seats.",
      source: "user-stated",
      updatedAt: "2026-01-01",
      shareable: true,
      confirmed: true,
    },
  ],
};

/** A fetch that answers with an SSE stream of the given JSON objects and records requests. */
export function sseFetch(events: unknown[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const body = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("");
    return new Response(body, {
      headers: { "Content-Type": "text/event-stream" },
    });
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

export async function collect<T>(it: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const x of it) out.push(x);
  return out;
}
