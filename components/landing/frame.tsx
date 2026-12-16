// The BlankFrame picture. The blue outline is the screen: everything inside it
// belongs to the service: it draws it, or uses BlankFrame's ready-made chat. The
// chat box is the exception: it's always the frame's (spec §9.4), restyled and
// placed by the service, so it carries the frame's outline.
// The person's layers sit behind the screen and peek out around its edges:
// they're the frame, working behind the scenes, never part of the interface.
// Plain markup, so it follows the theme and stays sharp at any size.

import { ArrowLeftRight, Brain, Lock, Mic, Sparkles } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

export const ACCENT = "oklch(0.55 0.2 260)";
export const tint = (pct: number) =>
  `color-mix(in oklch, ${ACCENT} ${pct}%, transparent)`;

export type Layer = "coordination" | "memory" | "context" | "agent";
export type Inside = "blank" | "chat" | "cards" | "deck" | "calendar";
type Size = "lg" | "md" | "sm";

export const LAYERS: Record<
  Layer,
  { name: string; icon: typeof Brain; short: string }
> = {
  coordination: {
    name: "Switch services",
    icon: ArrowLeftRight,
    short: "Switch",
  },
  memory: { name: "Memory", icon: Brain, short: "Memory" },
  context: { name: "Your context", icon: Lock, short: "Context" },
  agent: { name: "Your agent", icon: Sparkles, short: "Agent" },
};

/**
 * Geometry per size, in rem. `top`/`side`/`bottom` are how far each layer
 * reaches out from the screen; `tuck` is how far it slides in behind it.
 */
const GEOM: Record<
  Size,
  {
    top: number;
    side: number;
    bottom: number;
    tuck: number;
    screen: string;
    radius: string;
  }
> = {
  lg: {
    top: 3,
    side: 9,
    bottom: 3,
    tuck: 1.25,
    screen: "h-56 sm:h-64",
    radius: "rounded-2xl",
  },
  md: {
    top: 2.5,
    side: 5.75,
    bottom: 2.5,
    tuck: 1,
    screen: "h-44",
    radius: "rounded-xl",
  },
  sm: {
    top: 1.1,
    side: 1.4,
    bottom: 1.1,
    tuck: 0.45,
    screen: "h-24",
    radius: "rounded-lg",
  },
};

function Line({ w, lit }: { w: string; lit?: boolean }) {
  return (
    <span
      className="block h-1 rounded-full"
      style={{
        width: w,
        background: lit ? "rgb(255 255 255 / 0.6)" : tint(45),
      }}
    />
  );
}

/**
 * The frame. `size="lg"` names each layer; `size="md"` uses short names, for
 * three in a row; `size="sm"` is a thumbnail. `lit` highlights layers and dims
 * the rest; `quiet` dims them all, to draw the eye to the screen.
 */
export function Frame({
  inside,
  size = "lg",
  lit = [],
  services = ["Night Deck", "Calendar", "Trip planner"],
  active = 0,
  memoryNote,
  quiet,
  children,
}: {
  inside: Inside;
  size?: Size;
  lit?: Layer[];
  services?: string[];
  active?: number;
  memoryNote?: string;
  quiet?: boolean;
  children?: ReactNode;
}) {
  const g = GEOM[size];
  const lg = size === "lg";
  const named = size !== "sm";
  const isLit = (l: Layer) => lit.includes(l);
  const isDim = (l: Layer) => quiet || (lit.length > 0 && !lit.includes(l));
  const rem = (n: number) => `${n}rem`;
  const gap = size === "sm" ? 0.15 : 0.4;

  const panel = (
    l: Layer,
    style: CSSProperties,
    className: string,
    children: ReactNode,
  ) => {
    const on = isLit(l);
    return (
      <div
        data-layer={l}
        className={`absolute flex rounded-lg transition-[background-color,opacity] duration-500 motion-reduce:transition-none ${className}`}
        style={{
          ...style,
          background: on ? ACCENT : tint(16),
          color: on ? "white" : undefined,
          opacity: isDim(l) ? 0.45 : 1,
        }}
      >
        {children}
      </div>
    );
  };
  const label = (l: Layer) => {
    const { icon: Icon, name, short } = LAYERS[l];
    return (
      <span
        className={`flex shrink-0 items-center gap-1.5 font-semibold ${size === "sm" ? "text-[0px]" : "text-xs"}`}
      >
        <Icon aria-hidden className={size === "sm" ? "size-2.5" : "size-3.5"} />
        {named && (lg ? name : l === "coordination" ? null : short)}
      </span>
    );
  };

  // Side layers run the screen's full height; top and bottom fit between them.
  const sideV = { top: rem(g.top + gap), bottom: rem(g.bottom + gap) };
  // Top and bottom reach a little past the screen's sides, over the side layers.
  const reach = Math.max(0, g.side - g.tuck - (size === "sm" ? 0.3 : 1.5));
  const tb = { left: rem(reach), right: rem(reach) };
  const pad = (side: "top" | "bottom" | "left" | "right") => ({
    [`padding${side[0].toUpperCase()}${side.slice(1)}`]: rem(g.tuck + 0.25),
  });

  return (
    <div
      className="relative w-full"
      style={{
        paddingTop: rem(g.top - g.tuck),
        paddingBottom: rem(g.bottom - g.tuck),
        paddingLeft: rem(g.side - g.tuck),
        paddingRight: rem(g.side - g.tuck),
      }}
    >
      {/* Behind the screen: the frame's layers */}
      {panel(
        "coordination",
        { top: 0, height: rem(g.top), ...tb, ...pad("bottom") },
        `items-center gap-2 ${size === "sm" ? "px-1" : "px-3"}`,
        <>
          {label("coordination")}
          {size !== "sm" && (
            <span className="ml-auto flex min-w-0 gap-1 overflow-hidden">
              {services.map((s, i) => {
                const on = isLit("coordination");
                const current = i === active;
                return (
                  <span
                    key={s}
                    className={`truncate rounded-full px-2 py-0.5 text-[11px] ${current ? "font-medium" : ""}`}
                    style={{
                      background: current
                        ? on
                          ? "white"
                          : ACCENT
                        : on
                          ? "rgb(255 255 255 / 0.25)"
                          : tint(25),
                      color: current ? (on ? ACCENT : "white") : undefined,
                    }}
                  >
                    {s}
                  </span>
                );
              })}
            </span>
          )}
        </>,
      )}
      {panel(
        "memory",
        { left: 0, width: rem(g.side), ...sideV, ...pad("right") },
        `flex-col gap-2 ${size === "sm" ? "items-center p-1" : "p-2.5"}`,
        <>
          {label("memory")}
          {named && (
            <span className="space-y-1.5">
              {memoryNote && (
                <span
                  className="block rounded px-1.5 py-1 text-[10px] leading-tight font-medium"
                  style={{
                    background: isLit("memory") ? "white" : tint(30),
                    color: isLit("memory") ? ACCENT : undefined,
                  }}
                >
                  + {memoryNote}
                </span>
              )}
              <Line w="90%" lit={isLit("memory")} />
              <Line w="70%" lit={isLit("memory")} />
              <Line w="80%" lit={isLit("memory")} />
            </span>
          )}
        </>,
      )}
      {panel(
        "context",
        { right: 0, width: rem(g.side), ...sideV, ...pad("left") },
        `flex-col gap-2 ${size === "sm" ? "items-center p-1" : "p-2.5"}`,
        <>
          {label("context")}
          {named && (
            <span className="space-y-1.5">
              <Line w="85%" lit={isLit("context")} />
              <Line w="60%" lit={isLit("context")} />
              <span className="block pt-1 text-[10px] leading-tight opacity-80">
                On this device
              </span>
            </span>
          )}
        </>,
      )}
      {panel(
        "agent",
        { bottom: 0, height: rem(g.bottom), ...tb, ...pad("top") },
        `items-center gap-2 ${size === "sm" ? "px-1" : "px-3"}`,
        <>
          {label("agent")}
          {lg && (
            <span className="truncate text-xs opacity-75">
              Answers when a message is for the frame
            </span>
          )}
        </>,
      )}

      {/* The screen: the service's space, drawn by it or by the default chat */}
      <div
        className={`bg-background relative z-10 overflow-hidden border-2 shadow-lg ${g.radius} ${g.screen}`}
        style={{ borderColor: ACCENT }}
      >
        {children ?? <Blank inside={inside} lg={lg} />}
      </div>
    </div>
  );
}

/** The chat box: always the frame's, in the service's colours and position. */
function ChatBox({
  lg,
  tone,
  className,
  typed,
}: {
  lg: boolean;
  tone: "default" | "deck" | "calendar";
  className?: string;
  /** Text the person is typing, shown instead of the placeholder. */
  typed?: string;
}) {
  const style = {
    default: "border border-border bg-background text-muted-foreground",
    deck: "border border-fuchsia-400/50 bg-[#2a1446] text-fuchsia-200/80",
    calendar: "border border-slate-200 bg-white text-slate-400",
  }[tone];
  const send = { default: ACCENT, deck: "#e879f9", calendar: "#2563eb" }[tone];
  return (
    <span
      className={`flex items-center justify-between gap-2 rounded-full ${lg ? "h-8 px-3 text-xs" : "h-3 px-0.5"} ${style} ${className ?? ""}`}
      style={{
        outline: `${lg ? 2 : 1}px solid ${ACCENT}`,
        outlineOffset: lg ? 3 : 1,
      }}
    >
      {lg && (
        <span className={`truncate ${typed ? "text-white" : ""}`}>
          {typed ??
            (tone === "deck"
              ? "Talk to the deck…"
              : tone === "calendar"
                ? "Ask your calendar…"
                : "Message…")}
        </span>
      )}
      <span
        className={`ml-auto shrink-0 rounded-full ${lg ? "grid size-5 place-items-center" : "size-2"}`}
        style={{ background: send }}
      >
        {lg && <Mic aria-hidden className="size-3 text-white" />}
      </span>
    </span>
  );
}

/** What fills the screen. */
export function Blank({
  inside,
  lg,
  typed,
}: {
  inside: Inside;
  lg: boolean;
  typed?: string;
}) {
  const bubbles = (card: boolean) => (
    <div
      className={`bg-background flex h-full flex-col justify-end ${lg ? "gap-2 p-4" : "gap-1 p-1.5"}`}
    >
      <span
        className={`ml-auto rounded-xl rounded-br-sm text-white ${lg ? "px-3 py-1.5 text-sm" : "h-3 w-1/2"}`}
        style={{ background: ACCENT }}
      >
        {lg && "Plan a weekend in Lisbon"}
      </span>
      {card ? (
        <span
          className={`flex rounded-xl rounded-bl-sm border border-emerald-600/40 bg-emerald-600/10 ${lg ? "w-4/5 gap-3 p-2.5" : "h-7 w-3/4 gap-1 p-1"}`}
        >
          <span
            className={`shrink-0 rounded-md bg-emerald-600/40 ${lg ? "size-12" : "w-1/3"}`}
          />
          {lg && (
            <span className="min-w-0 text-sm">
              <span className="block font-medium">Lisbon, 2 nights</span>
              <span className="text-muted-foreground block text-xs">
                Fri–Sun · window seats · €312
              </span>
            </span>
          )}
        </span>
      ) : (
        <span
          className={`bg-muted rounded-xl rounded-bl-sm ${lg ? "w-4/5 px-3 py-1.5 text-sm" : "h-4 w-2/3"}`}
        >
          {lg && "Here are three ideas for a weekend in Lisbon…"}
        </span>
      )}
      <ChatBox lg={lg} tone="default" className={lg ? "mt-1" : ""} />
    </div>
  );

  switch (inside) {
    case "blank":
      return (
        <div
          className={`flex h-full flex-col ${lg ? "gap-3 p-3" : "gap-1 p-1.5"}`}
        >
          <div
            className={`flex flex-1 flex-col items-center justify-center gap-1 text-center ${lg ? "border-muted-foreground/40 rounded-lg border-2 border-dashed" : ""}`}
          >
            <span
              className={`font-semibold tracking-tight ${lg ? "text-3xl" : "text-[11px]"}`}
            >
              Blank
            </span>
            {lg && (
              <span className="text-muted-foreground max-w-[20rem] text-sm">
                The service’s space. It draws whatever it likes, or uses
                BlankFrame’s ready-made chat.
              </span>
            )}
          </div>
          <ChatBox
            lg={lg}
            tone="default"
            className={lg ? "mx-auto w-3/5" : ""}
          />
        </div>
      );
    case "chat":
      return bubbles(false);
    case "cards":
      return bubbles(true);
    case "deck":
      return (
        <div
          className={`flex h-full flex-col bg-[#1b0b2e] ${lg ? "p-4" : "p-1.5"}`}
        >
          <div className="flex flex-1 items-center justify-center gap-[8%]">
            <span className="aspect-square w-[24%] rounded-full border-2 border-fuchsia-400 shadow-[0_0_24px_rgb(217_70_239/0.4)]" />
            {lg && (
              <span className="font-mono text-lg text-cyan-200">122 BPM</span>
            )}
            <span className="aspect-square w-[24%] rounded-full border-2 border-cyan-300 shadow-[0_0_24px_rgb(34_211_238/0.4)]" />
          </div>
          <ChatBox
            lg={lg}
            tone="deck"
            className="mx-auto w-3/5"
            typed={typed}
          />
        </div>
      );
    case "calendar":
      return (
        <div
          className={`grid h-full bg-white ${lg ? "grid-cols-[1fr_9rem] gap-2 p-3" : "grid-cols-[1fr_1.75rem] gap-1 p-1"}`}
        >
          <div className="grid grid-cols-7 gap-0.5">
            {Array.from({ length: 28 }, (_, i) => (
              <span
                key={i}
                className={`rounded-sm ${[4, 11, 19].includes(i) ? "bg-blue-300" : "bg-slate-100"}`}
              />
            ))}
          </div>
          <div className="flex flex-col gap-1.5 rounded bg-slate-50 p-1.5">
            {["90%", "70%", "80%"].map((w) => (
              <span
                key={w}
                className="block h-1.5 rounded-full bg-slate-300"
                style={{ width: w }}
              />
            ))}
            <ChatBox lg={lg} tone="calendar" className="mt-auto" />
          </div>
        </div>
      );
  }
}
