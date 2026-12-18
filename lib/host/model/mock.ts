// Scripted stand-in for the user's model (mock phase). It is a real AI SDK
// LanguageModelV4, so the BlankFrame assistant, app sessions and transcript
// analysis use exactly the code paths a real provider would. Swapping in a
// provider means replacing `createUserModel`, nothing else.

import { MockLanguageModelV4 } from "ai/test";
import type {
  LanguageModelV4CallOptions,
  LanguageModelV4Content,
  LanguageModelV4Prompt,
} from "@ai-sdk/provider";

type Decision =
  | { tool: string; args: Record<string, unknown> }
  | { text: string };

interface Ctx {
  system: string;
  lastUser: string;
  toolNames: Set<string>;
  /** Present when the previous step was a tool call: its results. */
  toolResults?: { toolName: string; output: unknown }[];
}

function textOfContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((p: { type?: string; text?: string }) =>
      p.type === "text" ? (p.text ?? "") : "",
    )
    .join("");
}

function readPrompt(
  prompt: LanguageModelV4Prompt,
  tools: LanguageModelV4CallOptions["tools"],
): Ctx {
  const system = prompt
    .filter((m) => m.role === "system")
    .map((m) => m.content as string)
    .join("\n");
  let lastUser = "";
  for (const m of prompt)
    if (m.role === "user") lastUser = textOfContent(m.content);
  const last = prompt[prompt.length - 1];
  const toolResults =
    last?.role === "tool"
      ? last.content
          .filter((p) => p.type === "tool-result")
          .map((p) => {
            const r = p as {
              toolName: string;
              output: { type: string; value: unknown };
            };
            return { toolName: r.toolName, output: r.output?.value };
          })
      : undefined;
  return {
    system,
    lastUser: lastUser.trim(),
    toolNames: new Set(
      (tools ?? []).filter((t) => t.type === "function").map((t) => t.name),
    ),
    toolResults,
  };
}

const ACCENTS = ["pink", "blue", "green", "purple", "orange", "red", "teal"];

// --- BlankFrame assistant (spec §12.3) -----------------------------------------
function assistantDecision(c: Ctx): Decision | undefined {
  const u = c.lastUser;
  const has = (t: string) => c.toolNames.has(t);
  let m: RegExpMatchArray | null;

  if (has("apps_install") && (m = u.match(/\binstall\s+(\S+)/i)))
    return { tool: "apps_install", args: { url: m[1] } };
  if (
    has("handoff_start") &&
    (m = u.match(
      /\bsend (?:this|the|my)?\s*(.+?) (?:from (?:the )?(.+?) )?to (?:my |the )?(.+?)(?: app)?[.!]?$/i,
    ))
  ) {
    return {
      tool: "handoff_start",
      args: { what: m[1], fromApp: m[2] ?? "", toApp: m[3] },
    };
  }
  if (
    has("usage_query") &&
    (m = u.match(
      /how (?:long|much time) .*?(?:on|in|using|with) (?:the )?(.+?)(?: app)?(?: (?:in|over) the (?:last|past) (\d+)? ?(day|week|month|year)s?)?\??$/i,
    ))
  ) {
    const n = Number(m[2] ?? 1);
    const unitDays = { day: 1, week: 7, month: 30, year: 365 }[
      (m[3] ?? "month").toLowerCase() as "day"
    ];
    return { tool: "usage_query", args: { app: m[1], days: n * unitDays } };
  }
  if (has("settings_set")) {
    const accent = ACCENTS.find((a) => new RegExp(`\\b${a}\\b`, "i").test(u));
    if (
      accent &&
      /(colou?r|theme|scheme|make (?:the frame|blankframe)|accent)/i.test(u)
    ) {
      return { tool: "settings_set", args: { key: "accent", value: accent } };
    }
    if (/\b(dark|light) (mode|theme)\b/i.test(u)) {
      return {
        tool: "settings_set",
        args: {
          key: "colorScheme",
          value: u.match(/\b(dark|light)\b/i)![1].toLowerCase(),
        },
      };
    }
  }
  if (
    has("grants_revoke") &&
    (m = u.match(/stop sharing (?:my )?(.+?) with (?:the )?(.+?)[.!]?$/i))
  ) {
    return { tool: "grants_revoke", args: { what: m[1], app: m[2] } };
  }
  if (
    has("grants_list") &&
    (m = u.match(/what (?:can|does) (?:the )?(.+?) (?:see|know|access)/i))
  ) {
    return { tool: "grants_list", args: { app: m[1] } };
  }
  if (has("audit_query") && (m = u.match(/when did (?:the )?(.+?) last/i)))
    return { tool: "audit_query", args: { app: m[1] } };
  if (
    has("memory_share") &&
    (m = u.match(/share (?:my )?(.+?) with (?:the )?(.+?)[.!]?$/i))
  ) {
    return { tool: "memory_share", args: { topic: m[1], app: m[2] } };
  }
  if (has("memory_add") && (m = u.match(/^remember (?:that )?(.+?)[.!]?$/i)))
    return { tool: "memory_add", args: { text: m[1] } };
  if (has("memory_forget") && (m = u.match(/^forget (?:that )?(.+?)[.!]?$/i)))
    return { tool: "memory_forget", args: { text: m[1] } };
  if (has("memory_list") && /what do you (?:know|remember) about me/i.test(u))
    return { tool: "memory_list", args: {} };
  if (
    has("apps_remove") &&
    (m = u.match(/^(?:remove|uninstall|delete) (?:the )?(.+?)(?: app)?[.!]?$/i))
  ) {
    return { tool: "apps_remove", args: { app: m[1] } };
  }
  if (
    has("apps_close") &&
    (m = u.match(/^close (?:the )?(.+?)(?: app)?[.!]?$/i))
  )
    return { tool: "apps_close", args: { app: m[1] } };
  if (
    has("apps_open") &&
    (m = u.match(
      /^(?:open|launch|go to|start) (?:the )?(.+?)(?: app)?(?: (?:and|to|for) (.+?))?[.!]?$/i,
    ))
  ) {
    return { tool: "apps_open", args: { app: m[1], intent: m[2] ?? "" } };
  }
  if (
    has("apps_search") &&
    (m = u.match(/which app (?:can|could|will) (.+?)\??$/i))
  )
    return { tool: "apps_search", args: { query: m[1] } };
  if (has("apps_list") && /(what|which) apps|list (?:my )?apps/i.test(u))
    return { tool: "apps_list", args: {} };
  return undefined;
}

// --- Frame-hosted app sessions (spec §6.1) --------------------------------
function appSessionDecision(c: Ctx): Decision | undefined {
  const u = c.lastUser;
  const has = (t: string) => c.toolNames.has(t);
  let m: RegExpMatchArray | null;
  // Generic test syntax for any app's tools: "/tool_name {json args}".
  // The mock model can't understand free text for tools it doesn't know.
  if ((m = u.match(/^\/([\w.-]+)\s*(\{[\s\S]*\})?\s*$/)) && has(m[1])) {
    try {
      return {
        tool: m[1],
        args: m[2] ? (JSON.parse(m[2]) as Record<string, unknown>) : {},
      };
    } catch {
      return {
        text: `That isn't valid JSON for ${m[1]}. Try /${m[1]} {"key": "value"}.`,
      };
    }
  }
  if (
    has("add_note") &&
    (m = u.match(/^(?:note|add (?:a )?note|remember)[:\s]+(.+)$/i))
  )
    return { tool: "add_note", args: { text: m[1] } };
  if (has("list_notes") && /\b(list|show|see)\b.*\bnotes?\b/i.test(u))
    return { tool: "list_notes", args: {} };
  if (has("add_events")) {
    // Handed-off itineraries: "1. Tokyo — 2027-04-10 to 2027-04-13".
    const events = [
      ...u.matchAll(
        /(?:^|\n)\s*\d+\.\s*([^—\n-]+?)\s*[—-]+\s*(\d{4}-\d{2}-\d{2})\s*to\s*(\d{4}-\d{2}-\d{2})/g,
      ),
    ].map((e) => ({
      title: e[1].trim(),
      start: e[2],
      end: e[3],
    }));
    if (events.length) return { tool: "add_events", args: { events } };
  }
  if (has("add_event") && (m = u.match(/^add (.+?) on (\d{4}-\d{2}-\d{2})/i))) {
    return { tool: "add_event", args: { title: m[1], start: m[2], end: m[2] } };
  }
  if (
    has("list_events") &&
    /\b(show|list|what'?s)\b.*\b(calendar|events?|schedule)\b/i.test(u)
  )
    return { tool: "list_events", args: {} };
  return undefined;
}

// --- Transcript analysis (spec §12.6) ---------------------------------------
export const ANALYSIS_MARKER = "TASK: extract-memory-candidates";

function analysisDecision(c: Ctx): Decision {
  const facts: { topic: string; text: string }[] = [];
  const add = (topic: string, text: string) => {
    if (!facts.some((f) => f.text === text)) facts.push({ topic, text });
  };
  for (const line of c.lastUser.split("\n")) {
    const l = line.replace(/^user:\s*/i, "").trim();
    if (!/^user:/i.test(line)) continue;
    let m: RegExpMatchArray | null;
    if ((m = l.match(/\b(\d{2,3})\s*bpm\b/i)))
      add("music", `Likes sets around ${m[1]} BPM.`);
    if ((m = l.match(/\bI (?:love|like|prefer) ([^.!?]+)/i)))
      add(
        /house|techno|music|track|dj|bpm/i.test(m[1]) ? "music" : "general",
        `Likes ${m[1].trim()}.`,
      );
    if ((m = l.match(/\btrip to ([A-Z][a-z]+)/)))
      add("travel", `Has planned a trip to ${m[1]}.`);
    if ((m = l.match(/\bI(?:'m| am) (vegetarian|vegan)\b/i)))
      add("food", `Is ${m[1].toLowerCase()}.`);
  }
  return { text: JSON.stringify({ candidates: facts }) };
}

function summariseToolResults(c: Ctx): string {
  return (c.toolResults ?? [])
    .map((r) => {
      // The notes are on screen in the app's own card.
      if (r.toolName === "list_notes") return "Anything to add?";
      const out = r.output as
        | { summary?: string; content?: { type: string; text?: string }[] }
        | string
        | undefined;
      if (typeof out === "string") return out;
      if (out?.summary) return out.summary;
      const text = out?.content
        ?.map((p) => p.text ?? "")
        .join(" ")
        .trim();
      return text || `Done (${r.toolName}).`;
    })
    .join("\n");
}

function greetingFromContext(system: string): string {
  const m = system.match(/name=([^,\n]+)/);
  return m ? `Hi ${m[1].trim()}! ` : "";
}

export type MockRole = "assistant" | "app-session" | "analysis";

export function decide(role: MockRole, c: Ctx): Decision {
  if (role === "analysis" || c.system.includes(ANALYSIS_MARKER))
    return analysisDecision(c);
  if (c.toolResults) return { text: summariseToolResults(c) };
  const d = role === "assistant" ? assistantDecision(c) : appSessionDecision(c);
  if (d) return d;
  if (role === "assistant") {
    return {
      text: "I look after BlankFrame itself: opening and installing apps, usage, settings, permissions, memory and sending things between apps. Try “open Night Deck” or “make BlankFrame pink”.",
    };
  }
  return {
    text: `${greetingFromContext(c.system)}I can help with this app's tools: ${[...c.toolNames].join(", ") || "none"}.`,
  };
}

const usage = {
  inputTokens: { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 0, text: 0, reasoning: 0 },
};

let callCounter = 0;

/** The user's model. `modelId` is shown in settings; "mock:scripted" is the only one in the mock phase. */
export function createUserModel(role: MockRole, modelId = "mock:scripted") {
  return new MockLanguageModelV4({
    provider: "mock",
    modelId,
    doGenerate: async (options) => {
      const ctx = readPrompt(options.prompt, options.tools);
      const d = decide(role, ctx);
      const content: LanguageModelV4Content[] =
        "tool" in d
          ? [
              {
                type: "tool-call",
                toolCallId: `call_${++callCounter}`,
                toolName: d.tool,
                input: JSON.stringify(d.args),
              },
            ]
          : [{ type: "text", text: d.text }];
      return {
        content,
        finishReason: {
          unified: "tool" in d ? "tool-calls" : "stop",
          raw: undefined,
        },
        usage,
        warnings: [],
      };
    },
  });
}
