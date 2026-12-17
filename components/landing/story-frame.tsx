"use client";

// "Even a full app has your frame behind it": one large frame that steps
// through what the frame does while Night Deck fills the screen. Steps advance
// on their own until the person picks one; never for reduced motion.

import { useEffect, useState } from "react";
import { ACCENT, Blank, Frame, type Inside, type Layer } from "./frame";

type Step = {
  title: string;
  text: string;
  inside: Inside;
  active: number;
  lit?: Layer[];
  quiet?: boolean;
  typed?: string;
  consent?: boolean;
  memoryNote?: string;
};

const STEPS: Step[] = [
  {
    title: "You ask for a set",
    text: "Night Deck draws the screen and runs its own AI. Your message goes straight to it: the frame works out by itself that it isn’t meant for the frame, without asking you.",
    inside: "deck",
    active: 0,
    quiet: true,
    typed: "play something with vocals",
  },
  {
    title: "It asks for your taste in music",
    text: "The frame shows exactly what it would get, and you decide. The rest of what you keep stays on your device.",
    inside: "deck",
    active: 0,
    lit: ["context"],
    consent: true,
  },
  {
    title: "The frame remembers",
    text: "Later, it suggests a memory from the conversation. Nothing is kept until you say so.",
    inside: "deck",
    active: 0,
    lit: ["memory"],
    memoryNote: "Likes vocal edits",
  },
  {
    title: "You switch to Calendar",
    text: "A different service, a different screen. The same frame comes with you: what you’ve shared, what it remembers, and your agent.",
    inside: "calendar",
    active: 1,
    lit: ["coordination"],
    memoryNote: "Likes vocal edits",
  },
];

/** The frame's permission prompt, drawn by the frame on top of the service. */
function Consent() {
  return (
    <div className="absolute inset-0 grid place-items-center bg-black/40 p-4">
      <div
        className="bg-background w-full max-w-[17rem] rounded-xl p-3 text-left shadow-xl"
        style={{ outline: `2px solid ${ACCENT}`, outlineOffset: 3 }}
      >
        <p className="text-muted-foreground text-[11px]">Night Deck wants to</p>
        <p className="text-sm font-medium">See what you share about music</p>
        <div className="bg-muted mt-2 rounded-md px-2 py-1.5">
          <p className="text-muted-foreground text-[10px] font-medium">
            It will see
          </p>
          <p className="text-xs">“Prefers deep house around 122 BPM.”</p>
        </div>
        <div className="mt-2.5 flex justify-end gap-1.5 text-[11px]">
          <span className="border-border mr-auto rounded-md border px-2 py-1">
            Don’t allow
          </span>
          <span
            className="rounded-md px-2 py-1 font-medium text-white"
            style={{ background: ACCENT }}
          >
            Allow once
          </span>
        </div>
      </div>
    </div>
  );
}

export function StoryFrame() {
  const [i, setI] = useState(0);
  const [auto, setAuto] = useState(true);

  useEffect(() => {
    if (!auto || window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      return;
    const t = setInterval(() => setI((n) => (n + 1) % STEPS.length), 4000);
    return () => clearInterval(t);
  }, [auto]);

  const step = STEPS[i];
  return (
    <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)] lg:gap-12">
      <ol className="order-2 space-y-2 lg:order-1">
        {STEPS.map((s, n) => {
          const on = n === i;
          return (
            <li key={s.title}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => {
                  setAuto(false);
                  setI(n);
                }}
                className={`flex w-full gap-3 rounded-xl p-3 text-left transition-colors ${on ? "bg-background ring-border shadow-sm ring-1" : "hover:bg-muted/60"}`}
              >
                <span
                  className="grid size-7 shrink-0 place-items-center rounded-full text-sm font-semibold transition-colors"
                  style={
                    on
                      ? { background: ACCENT, color: "white" }
                      : { background: "var(--muted)" }
                  }
                >
                  {n + 1}
                </span>
                <span>
                  <span
                    className={`block font-semibold ${on ? "" : "text-muted-foreground"}`}
                  >
                    {s.title}
                  </span>
                  {on && (
                    <span className="text-muted-foreground mt-0.5 block text-sm">
                      {s.text}
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <div className="order-1 lg:order-2" aria-live="polite">
        <span className="sr-only">
          Step {i + 1}: {step.title}. {step.text}
        </span>
        <div className="hidden sm:block">
          <Frame
            inside={step.inside}
            active={step.active}
            lit={step.lit}
            quiet={step.quiet}
            memoryNote={step.memoryNote}
            services={["Night Deck", "Calendar", "Trip planner"]}
          >
            <Blank inside={step.inside} lg typed={step.typed} />
            {step.consent && <Consent />}
          </Frame>
        </div>
        <div className="sm:hidden">
          <Frame
            inside={step.inside}
            size="md"
            active={step.active}
            lit={step.lit}
            quiet={step.quiet}
            memoryNote={step.memoryNote}
            services={["Night Deck", "Calendar"]}
          >
            <Blank inside={step.inside} lg={false} />
          </Frame>
        </div>
      </div>
    </div>
  );
}
