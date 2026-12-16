// The pictures on the For humans page. Plain markup, so they follow the theme
// and stay sharp at any size. Each one describes itself to screen readers.

import { ArrowRight, Check, Lock, LockOpen, X } from "lucide-react";
import Image from "next/image";
import type { ReactNode } from "react";

const ACCENT = "oklch(0.55 0.2 260)";

function MiniWindow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="border-border bg-background overflow-hidden rounded-lg border">
      <div className="border-border text-muted-foreground flex items-center gap-1.5 border-b px-3 py-2 text-xs">
        <span className="bg-muted-foreground/40 size-2 rounded-full" />
        {label}
      </div>
      {children}
    </div>
  );
}

/** A closed assistant holds the interface and your context; BlankFrame leaves both open. */
export function LockInDiagram() {
  return (
    <figure
      role="img"
      aria-label="Two diagrams. In one provider's AI app, every service looks the same inside the provider's interface, the provider's model is in every conversation, and your context stays with them. In BlankFrame, each service has its own design, your own agent runs on any model you choose, and your context moves with you across all of them."
      className="my-8 grid gap-4 sm:grid-cols-2"
    >
      <div className="bg-muted flex flex-col rounded-xl p-4">
        <p className="text-muted-foreground mb-3 text-sm font-semibold">
          One provider’s AI app
        </p>
        <div className="flex-1">
          <MiniWindow label="Their interface">
            <div className="space-y-2 p-3">
              {["Service A", "Service B", "Service C"].map((s) => (
                <div
                  key={s}
                  className="bg-muted text-muted-foreground rounded-md px-3 py-3.5 text-xs"
                >
                  {s}
                </div>
              ))}
            </div>
          </MiniWindow>
        </div>
        <div className="mt-3 space-y-2">
          {[
            "Their model in every conversation",
            "Your context stays with them",
          ].map((limit) => (
            <div
              key={limit}
              className="border-muted-foreground/40 text-muted-foreground flex items-center gap-2 rounded-lg border border-dashed px-3 py-2.5 text-sm"
            >
              <Lock aria-hidden className="size-4 shrink-0" />
              {limit}
            </div>
          ))}
        </div>
      </div>

      <div
        className="flex flex-col rounded-xl p-4"
        style={{
          background: `color-mix(in oklch, ${ACCENT} 10%, transparent)`,
        }}
      >
        <p className="mb-3 text-sm font-semibold">BlankFrame</p>
        <div className="flex-1">
          <MiniWindow label="Open source frame">
            <div className="grid grid-cols-3 gap-2 p-3">
              <div className="flex h-[8.5rem] items-center justify-center gap-1 rounded-md bg-[#1b0b2e]">
                <span className="size-5 rounded-full border-2 border-fuchsia-400" />
                <span className="size-5 rounded-full border-2 border-cyan-300" />
              </div>
              <div className="border-border flex h-[8.5rem] flex-col gap-1.5 rounded-md border bg-white p-2">
                {[0, 1, 2, 3].map((i) => (
                  <span
                    key={i}
                    className="h-3 rounded-sm border-l-2 border-blue-500 bg-slate-100"
                  />
                ))}
              </div>
              <div className="flex h-[8.5rem] items-end justify-center gap-1 rounded-md bg-emerald-700 p-2">
                {[40, 70, 50, 90].map((h) => (
                  <span
                    key={h}
                    className="w-2 rounded-t-sm bg-emerald-200"
                    style={{ height: `${h}%` }}
                  />
                ))}
              </div>
            </div>
          </MiniWindow>
        </div>
        <div className="mt-3 space-y-2">
          {[
            "Your agent, on any model you choose",
            "Your context comes with you",
          ].map((freedom) => (
            <div
              key={freedom}
              className="flex items-center gap-2 rounded-lg border border-transparent px-3 py-2.5 text-sm font-medium text-white"
              style={{ background: ACCENT }}
            >
              <LockOpen aria-hidden className="size-4 shrink-0" />
              {freedom}
            </div>
          ))}
        </div>
      </div>
    </figure>
  );
}

type Stop = { label: string; kind: "you" | "theirs" | "agent" | "service" };

const YOU: Stop = { label: "You", kind: "you" };
const STOP_STYLE: Record<Stop["kind"], string> = {
  you: "border border-border bg-background",
  theirs: "bg-muted-foreground/70 text-white",
  agent: "text-white",
  service: "bg-emerald-700 text-white",
};

function Route({ stops, compact }: { stops: Stop[]; compact?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {stops.map((stop, i) => (
        <span key={stop.label} className="flex items-center gap-1.5">
          {i > 0 && (
            <ArrowRight
              aria-label="to"
              className="text-muted-foreground size-3.5"
            />
          )}
          <span
            className={`rounded-md font-medium ${compact ? "px-2 py-1 text-xs" : "px-2.5 py-1.5 text-sm"} ${STOP_STYLE[stop.kind]}`}
            style={stop.kind === "agent" ? { background: ACCENT } : undefined}
          >
            {stop.label}
          </span>
        </span>
      ))}
    </div>
  );
}

const AGENT_ROUTES: { service: string; stops: Stop[]; result: string }[] = [
  {
    service: "Service brings tools",
    stops: [
      YOU,
      { label: "Your agent", kind: "agent" },
      { label: "Their tools", kind: "service" },
    ],
    result: "Your agent and your model do the work",
  },
  {
    service: "Service brings its own AI",
    stops: [YOU, { label: "Their AI", kind: "service" }],
    result: "Just their AI. BlankFrame draws the chat",
  },
  {
    service: "Full app",
    stops: [YOU, { label: "Their AI and interface", kind: "service" }],
    result: "Just their AI. They draw everything",
  },
];

/** Who sits between the person and a service: always the provider elsewhere; here, it depends on the service. */
export function AgentRoutes() {
  const row = "grid gap-x-4 gap-y-2 sm:grid-cols-[10.5rem_1fr] sm:items-center";
  return (
    <div className="my-6 space-y-3">
      <section
        aria-label="One provider's AI app"
        className="bg-muted rounded-xl p-4"
      >
        <p className="text-muted-foreground mb-3 text-sm font-semibold">
          One provider’s AI app
        </p>
        <div className={row}>
          <p className="text-sm font-medium">Every service</p>
          <div>
            <Route
              stops={[
                YOU,
                { label: "Their model", kind: "theirs" },
                { label: "The service", kind: "service" },
              ]}
            />
            <p className="text-muted-foreground mt-1.5 text-sm">
              Always in the middle. Developers can’t bypass it
            </p>
          </div>
        </div>
      </section>
      <section
        aria-label="BlankFrame"
        className="rounded-xl p-4"
        style={{
          background: `color-mix(in oklch, ${ACCENT} 10%, transparent)`,
        }}
      >
        <p className="mb-3 text-sm font-semibold">BlankFrame</p>
        <ul className="!my-0 !list-none space-y-4 !pl-0">
          {AGENT_ROUTES.map((r) => (
            <li key={r.service} className={row}>
              <p className="!my-0 text-sm font-medium">{r.service}</p>
              <div>
                <Route stops={r.stops} />
                <p className="text-muted-foreground !mt-1.5 !mb-0 text-sm">
                  {r.result}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export function Screenshot({
  src,
  alt,
  width,
  height,
  sizes,
}: {
  src: string;
  alt: string;
  width: number;
  height: number;
  sizes: string;
}) {
  return (
    <Image
      src={src}
      alt={alt}
      width={width}
      height={height}
      sizes={sizes}
      className="border-border rounded-lg border"
    />
  );
}

const COMPARISON = [
  {
    name: "Web browser",
    serves: "Web apps",
    model: "None built in",
    context: "Separate on every site",
    open: true,
  },
  {
    name: "A provider’s AI app",
    serves: "One provider’s AI",
    model: "Theirs, always involved",
    context: "Locked to that provider",
    open: false,
  },
  {
    name: "BlankFrame",
    serves: "Any AI service",
    model: "You choose, or the service brings its own",
    context: "Yours, across every service",
    open: true,
    us: true,
  },
];

export function ComparisonCards() {
  return (
    <div className="my-6 grid gap-3 sm:grid-cols-3">
      {COMPARISON.map((c) => (
        <section
          key={c.name}
          aria-label={c.name}
          className={`rounded-xl p-4 ${c.us ? "text-white" : "bg-muted"}`}
          style={c.us ? { background: ACCENT } : undefined}
        >
          <p className="font-semibold">{c.name}</p>
          <dl className="mt-3 space-y-3 text-sm">
            <div>
              <dt className={c.us ? "text-white/75" : "text-muted-foreground"}>
                Serves
              </dt>
              <dd>{c.serves}</dd>
            </div>
            <div>
              <dt className={c.us ? "text-white/75" : "text-muted-foreground"}>
                AI model
              </dt>
              <dd>{c.model}</dd>
            </div>
            <div>
              <dt className={c.us ? "text-white/75" : "text-muted-foreground"}>
                Your context
              </dt>
              <dd>{c.context}</dd>
            </div>
            <div>
              <dt className={c.us ? "text-white/75" : "text-muted-foreground"}>
                Open to any service
              </dt>
              <dd className="flex items-center gap-1.5">
                {c.open ? (
                  <Check aria-hidden className="size-4" />
                ) : (
                  <X aria-hidden className="size-4" />
                )}
                {c.open ? "Yes" : "No"}
              </dd>
            </div>
          </dl>
        </section>
      ))}
    </div>
  );
}

function FakeSwitch({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden
      className="relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors"
      style={{ background: on ? ACCENT : "var(--muted-foreground)" }}
    >
      <span
        className={`absolute top-0.5 size-4 rounded-full bg-white shadow-sm ${on ? "left-[1.125rem]" : "left-0.5"}`}
      />
    </span>
  );
}

function StepBadge({ n }: { n: number }) {
  return (
    <span
      className="grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold text-white"
      style={{ background: ACCENT }}
    >
      {n}
    </span>
  );
}

const MEMORY = "Prefers window seats on trains.";

/**
 * The two-key rule, as the two screens the person actually sees: the switch on
 * the item in Your data, and the app's permission prompt. Only when both are
 * yes does the item reach the app.
 */
export function SharingFlow() {
  const outcomes: { item: boolean; app: boolean }[] = [
    { item: true, app: true },
    { item: true, app: false },
    { item: false, app: true },
  ];
  return (
    <figure
      role="img"
      aria-label={`How sharing works. Step 1: in Your data, you turn on "Apps can ask for this" for the memory "${MEMORY}". Step 2: Trip planner asks to see what you share about travel, and you allow it. Only with both does Trip planner receive that memory. If the item isn't shareable, or you don't allow the app, nothing is sent.`}
      className="my-8"
    >
      <div className="grid items-stretch gap-3 sm:grid-cols-[1fr_auto_1fr]">
        {/* Key 1: the item */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <StepBadge n={1} />
            You mark the item shareable
          </div>
          <MiniWindow label="Your data · About you · Memories">
            <div className="space-y-2 p-3">
              <p className="text-muted-foreground !my-0 text-xs font-semibold tracking-wide uppercase">
                Travel
              </p>
              <p className="!my-0 text-sm">“{MEMORY}”</p>
              <div
                className="flex items-center justify-between gap-3 rounded-md px-2 py-2 ring-2"
                style={{ ["--tw-ring-color" as string]: ACCENT }}
              >
                <span className="text-sm font-medium">
                  Apps can ask for this
                </span>
                <FakeSwitch on />
              </div>
            </div>
          </MiniWindow>
          <p className="text-muted-foreground !my-0 text-xs">
            Set per item, in the menu. Each item sits under a topic, like
            travel.
          </p>
        </div>

        <div
          aria-hidden
          className="text-muted-foreground grid place-items-center text-2xl font-light"
        >
          +
        </div>

        {/* Key 2: the app */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <StepBadge n={2} />
            You allow the app to see it
          </div>
          <MiniWindow label="BlankFrame · Trip planner wants to">
            <div className="space-y-3 p-3">
              <p className="!my-0 text-sm font-medium">
                See what you share about travel
              </p>
              <div className="bg-muted rounded-md px-2 py-1.5">
                <p className="text-muted-foreground !my-0 text-[11px] font-medium">
                  It will see
                </p>
                <p className="!my-0 text-xs">“{MEMORY}”</p>
              </div>
              <div className="flex flex-wrap justify-end gap-1.5 text-xs">
                <span className="border-border mr-auto rounded-md border px-2 py-1">
                  Don’t allow
                </span>
                <span className="border-border rounded-md border px-2 py-1">
                  Always allow
                </span>
                <span
                  className="ring-offset-background rounded-md px-2 py-1 font-medium text-white ring-2 ring-offset-1"
                  style={{
                    background: ACCENT,
                    ["--tw-ring-color" as string]: ACCENT,
                  }}
                >
                  Allow once
                </span>
              </div>
            </div>
          </MiniWindow>
          <p className="text-muted-foreground !my-0 text-xs">
            Asked by the app when it needs it. Per app.
          </p>
        </div>
      </div>

      <div aria-hidden className="flex justify-center py-2">
        <ArrowRight className="text-muted-foreground size-5 rotate-90" />
      </div>

      <div
        className="mx-auto max-w-md rounded-xl border-2 p-4 text-center"
        style={{ borderColor: ACCENT }}
      >
        <p className="!my-0 text-sm font-semibold">
          Trip planner gets it, with your next message
        </p>
        <p className="!mt-1 !mb-0 text-sm">“{MEMORY}”</p>
      </div>

      <div className="mx-auto mt-4 grid max-w-xl gap-2 sm:grid-cols-3">
        {outcomes.map((o) => {
          const sent = o.item && o.app;
          return (
            <div
              key={`${o.item}-${o.app}`}
              className={`rounded-lg px-3 py-2 text-xs ${sent ? "text-white" : "bg-muted"}`}
              style={sent ? { background: ACCENT } : undefined}
            >
              <span className="flex items-center gap-1.5">
                {o.item ? (
                  <Check aria-hidden className="size-3.5" />
                ) : (
                  <X aria-hidden className="size-3.5" />
                )}{" "}
                Item shareable
              </span>
              <span className="mt-0.5 flex items-center gap-1.5">
                {o.app ? (
                  <Check aria-hidden className="size-3.5" />
                ) : (
                  <X aria-hidden className="size-3.5" />
                )}{" "}
                App allowed
              </span>
              <span className="mt-1.5 block font-semibold">
                {sent ? "Sent" : "Nothing sent"}
              </span>
            </div>
          );
        })}
      </div>
    </figure>
  );
}

type Who = "agent" | "theirs";
type Draws = "chat" | "cards" | "all";

/** A thumbnail of the screen at each level of "who draws it". */
function ScreenThumb({ draws, dark }: { draws: Draws; dark?: boolean }) {
  const lines = (widths: string[], tone: string) =>
    widths.map((w) => (
      <span
        key={w}
        className={`block h-1 rounded-full ${tone}`}
        style={{ width: w }}
      />
    ));
  return (
    <div
      aria-hidden
      className="border-border bg-background h-24 w-full overflow-hidden rounded-md border p-2"
    >
      {draws === "all" ? (
        dark ? (
          <div className="flex h-full items-center justify-center gap-2 rounded bg-[#1b0b2e]">
            <span className="size-8 rounded-full border-2 border-fuchsia-400" />
            <span className="size-8 rounded-full border-2 border-cyan-300" />
          </div>
        ) : (
          <div className="grid h-full grid-cols-[1fr_2.25rem] gap-1 rounded bg-white p-1">
            <div className="grid grid-cols-4 gap-0.5">
              {Array.from({ length: 12 }, (_, i) => (
                <span
                  key={i}
                  className={`rounded-sm ${i === 2 || i === 9 ? "bg-blue-300" : "bg-slate-100"}`}
                />
              ))}
            </div>
            <div className="space-y-1 rounded-sm bg-slate-50 p-1">
              {lines(["100%", "70%", "85%"], "bg-slate-300")}
            </div>
          </div>
        )
      ) : (
        <div className="flex h-full flex-col justify-end gap-1">
          {/* An earlier exchange, so it reads as a conversation */}
          <span className="flex items-end gap-1 opacity-70">
            <span className="bg-muted-foreground/40 size-2.5 shrink-0 rounded-full" />
            <span className="bg-muted block w-2/5 rounded-lg rounded-bl-sm px-1.5 py-1">
              {lines(["100%"], "bg-muted-foreground/40")}
            </span>
          </span>
          {/* The person's message, on the right */}
          <span
            className="ml-auto block w-1/2 space-y-0.5 rounded-lg rounded-br-sm px-1.5 py-1"
            style={{ background: ACCENT }}
          >
            {lines(["100%", "60%"], "bg-white/70")}
          </span>
          {/* The reply, on the left, with a card when the service sends one */}
          <span className="flex items-end gap-1">
            <span className="bg-muted-foreground/40 size-2.5 shrink-0 rounded-full" />
            {draws === "cards" ? (
              <span className="flex w-3/4 gap-1 rounded-lg rounded-bl-sm border border-emerald-600/50 bg-emerald-600/10 p-1">
                <span className="w-1/3 rounded-sm bg-emerald-600/40" />
                <span className="flex-1 space-y-0.5 py-0.5">
                  {lines(["100%", "70%", "50%"], "bg-emerald-700/40")}
                </span>
              </span>
            ) : (
              <span className="bg-muted block w-2/3 space-y-0.5 rounded-lg rounded-bl-sm px-1.5 py-1">
                {lines(["100%", "85%", "40%"], "bg-muted-foreground/40")}
              </span>
            )}
          </span>
          {/* The input bar */}
          <span className="border-border mt-0.5 flex h-4 items-center justify-end rounded-full border px-0.5">
            <span
              className="size-3 rounded-full"
              style={{ background: ACCENT }}
            />
          </span>
        </div>
      )}
    </div>
  );
}

const DRAW_ROWS: { draws: Draws; title: string; detail: string }[] = [
  {
    draws: "chat",
    title: "BlankFrame draws the chat",
    detail: "You send no interface at all",
  },
  {
    draws: "cards",
    title: "Chat, plus your cards",
    detail: "Widgets appear in the conversation",
  },
  {
    draws: "all",
    title: "You draw everything",
    detail: "Your page fills the screen",
  },
];

const EXAMPLES: Record<Draws, Record<Who, { name: string; dark?: boolean }>> = {
  chat: { agent: { name: "Any tools-only service" }, theirs: { name: "Echo" } },
  cards: { agent: { name: "Notes" }, theirs: { name: "Trip planner" } },
  all: {
    agent: { name: "Calendar" },
    theirs: { name: "Night Deck", dark: true },
  },
};

/**
 * Two independent choices a service makes: whose AI answers (columns) and how
 * much of the screen it draws (rows). Each cell is a demo app that makes that
 * pair of choices.
 */
export function ChoicesGrid() {
  const cols: { who: Who; title: string; route: Stop[]; protocol: string }[] = [
    {
      who: "agent",
      title: "The person’s agent",
      route: [
        { label: "Their agent", kind: "agent" },
        { label: "Your tools", kind: "service" },
      ],
      protocol:
        "You provide tools. Their agent calls them, and your page, if you have one, shows the results.",
    },
    {
      who: "theirs",
      title: "Your own AI",
      route: [{ label: "Your AI", kind: "service" }],
      protocol:
        "You run your own agent, on any model, and BlankFrame relays the conversation.",
    },
  ];
  return (
    <figure
      role="img"
      aria-label="A grid of two choices. Columns: whose AI answers, the person's agent using your tools, or your own AI. Rows: how much you draw, from BlankFrame drawing the chat, to chat plus your cards, to drawing everything. Examples: any tools-only service and Echo draw nothing; Notes and Trip planner add cards; Calendar and Night Deck draw everything."
      className="my-6"
    >
      <div className="grid gap-x-3 gap-y-3 sm:grid-cols-[8.5rem_1fr_1fr]">
        <div className="text-muted-foreground hidden flex-col justify-between pb-1 text-xs font-medium sm:flex">
          <span className="text-right">Whose AI answers →</span>
          <span>How much you draw ↓</span>
        </div>
        {cols.map((c) => (
          <div
            key={c.who}
            className="rounded-xl p-3"
            style={{
              background:
                c.who === "agent"
                  ? `color-mix(in oklch, ${ACCENT} 10%, transparent)`
                  : "var(--muted)",
            }}
          >
            <p className="!my-0 text-sm font-semibold">{c.title}</p>
            <div className="mt-2">
              <Route stops={c.route} compact />
            </div>
            <p className="text-muted-foreground !mt-2 !mb-0 text-xs">
              {c.protocol}
            </p>
          </div>
        ))}

        {DRAW_ROWS.map((r) => (
          <div key={r.draws} className="contents">
            <div className="flex flex-col justify-center pt-2 sm:pt-0">
              <p className="!my-0 text-sm font-semibold">{r.title}</p>
              <p className="text-muted-foreground !my-0 text-xs">{r.detail}</p>
            </div>
            {cols.map((c) => {
              const ex = EXAMPLES[r.draws][c.who];
              return (
                <div
                  key={c.who}
                  className="border-border rounded-lg border p-2"
                >
                  <ScreenThumb draws={r.draws} dark={ex.dark} />
                  <p className="!mt-1.5 !mb-0 text-xs">
                    <span className="font-medium">{ex.name}</span>
                    <span className="text-muted-foreground sm:hidden">
                      {" "}
                      · {c.title}
                    </span>
                  </p>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </figure>
  );
}

const ASK_STEPS: { title: string; text: string }[] = [
  {
    title: "The app asks",
    text: "For one permission, like your travel memories, when it needs it.",
  },
  {
    title: "You see exactly what",
    text: "BlankFrame shows the actual words that would be sent, built the same way as the real delivery.",
  },
  {
    title: "You choose",
    text: "No, once, or until you turn it off. Either way, it’s noted in the app’s activity log.",
  },
  {
    title: "It’s delivered with your next message",
    text: "Never when the app first opens. Only the items that pass both keys.",
  },
];

/** The moment of asking, step by step. */
export function AskSteps() {
  return (
    <ol className="!my-6 grid !list-none gap-2 !pl-0 sm:grid-cols-4">
      {ASK_STEPS.map((s, i) => (
        <li key={s.title} className="bg-muted !my-0 rounded-xl p-3">
          <span
            className="grid size-6 place-items-center rounded-full text-xs font-semibold text-white"
            style={{ background: ACCENT }}
          >
            {i + 1}
          </span>
          <p className="!mt-2 !mb-0 text-sm font-medium">{s.title}</p>
          <p className="text-muted-foreground !mt-0.5 !mb-0 text-sm">
            {s.text}
          </p>
        </li>
      ))}
    </ol>
  );
}
