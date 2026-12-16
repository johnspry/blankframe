"use client";

// The hero: one frame, with the blank cycling through services. The frame
// never changes; only the inside does. Stops cycling for reduced motion, and
// whenever the person picks a view themself.

import { useEffect, useState } from "react";
import { ACCENT, Blank, Frame, type Inside, tint } from "./frame";

const VIEWS: { inside: Inside; label: string; active: number }[] = [
  { inside: "blank", label: "Blank", active: -1 },
  { inside: "deck", label: "Night Deck", active: 0 },
  { inside: "calendar", label: "Calendar", active: 1 },
  { inside: "cards", label: "Trip planner", active: 2 },
];

export function HeroFrame() {
  const [i, setI] = useState(0);
  const [auto, setAuto] = useState(true);

  useEffect(() => {
    if (!auto || window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      return;
    const t = setInterval(() => setI((n) => (n + 1) % VIEWS.length), 2800);
    return () => clearInterval(t);
  }, [auto]);

  const view = VIEWS[i];
  return (
    <div>
      {/* Short names on phones, full names from sm up */}
      <div className="sm:hidden">
        <Frame
          inside={view.inside}
          active={view.active}
          size="md"
          services={["Night Deck", "Calendar"]}
        />
      </div>
      <div className="hidden sm:block">
        <Frame inside={view.inside} active={view.active}>
          {VIEWS.map((v, n) => (
            <div
              key={v.inside}
              aria-hidden={n !== i}
              className="absolute inset-0 transition-opacity duration-700 motion-reduce:transition-none"
              style={{ opacity: n === i ? 1 : 0 }}
            >
              <Blank inside={v.inside} lg />
            </div>
          ))}
        </Frame>
      </div>
      <p className="text-muted-foreground mx-auto mt-4 flex w-fit flex-col items-start gap-1 text-left text-xs">
        <span className="flex items-center gap-1.5">
          <span
            aria-hidden
            className="size-3 rounded-sm border-2"
            style={{ borderColor: ACCENT }}
          />
          Inside the line: the service’s space, drawn by the service or by
          BlankFrame’s ready-made chat
        </span>
        <span className="flex items-center gap-1.5">
          <span
            aria-hidden
            className="border-border h-2.5 w-5 rounded-full border"
            style={{ outline: `1.5px solid ${ACCENT}`, outlineOffset: 1.5 }}
          />
          The chat box: always the frame’s, restyled by the service
        </span>
        <span className="flex items-center gap-1.5">
          <span
            aria-hidden
            className="size-3 rounded-sm"
            style={{ background: tint(25) }}
          />
          Behind it: your frame, working behind the scenes
        </span>
      </p>
      <div
        className="mt-3 flex flex-wrap items-center justify-center gap-1.5"
        role="group"
        aria-label="What's inside the frame"
      >
        {VIEWS.map((v, n) => (
          <button
            key={v.inside}
            type="button"
            aria-pressed={n === i}
            onClick={() => {
              setAuto(false);
              setI(n);
            }}
            className="rounded-full border px-3 py-1 text-xs font-medium transition-colors"
            style={
              n === i
                ? { background: ACCENT, borderColor: ACCENT, color: "white" }
                : { borderColor: "var(--border)" }
            }
          >
            {v.label}
          </button>
        ))}
      </div>
    </div>
  );
}
