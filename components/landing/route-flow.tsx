// What happens to a message when a service brings its own AI: on send, the
// frame works out by itself which way it goes (nobody is asked), and the text goes on unchanged. No model of the
// frame's sits between the person and the service.

import { ArrowRight, Sparkles, Zap } from "lucide-react";
import { ACCENT, tint } from "./frame";

/** Until the router has a measured figure, say what the spec promises (§9.5). */
const CHECK_COST = "no noticeable delay";

export function RouteFlow() {
  return (
    <figure
      role="img"
      aria-label={`What happens to a message. You type "faster" in Night Deck. The frame works out by itself, with ${CHECK_COST} and without asking you, whether it's for the frame or the service. Almost everything goes straight to Night Deck's own AI, exactly as typed. Only requests for the frame itself, like opening another app or changing a permission, go to your agent.`}
      className="mx-auto max-w-4xl"
    >
      <div className="grid items-center gap-3 md:grid-cols-[1fr_auto_1.1fr_auto_1.3fr]">
        {/* The message */}
        <div className="border-border bg-background rounded-xl border p-4">
          <p className="text-muted-foreground text-xs font-medium">
            You type, in Night Deck
          </p>
          <p
            className="mt-2 inline-block rounded-xl rounded-br-sm px-3 py-1.5 text-sm text-white"
            style={{ background: ACCENT }}
          >
            faster
          </p>
        </div>

        <ArrowRight
          aria-hidden
          className="text-muted-foreground mx-auto size-5 rotate-90 md:rotate-0"
        />

        {/* The check: part of the frame */}
        <div className="rounded-xl p-4" style={{ background: tint(16) }}>
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <Zap aria-hidden className="size-4" style={{ color: ACCENT }} />
            Sorted automatically
          </p>
          <p className="mt-1 text-sm">
            The frame works out by itself whether it’s for the frame or the
            service. Nobody has to confirm anything.
          </p>
          <p
            className="bg-background mt-2 inline-block rounded-full px-2 py-0.5 text-xs font-medium"
            style={{ color: ACCENT }}
          >
            {CHECK_COST}
          </p>
        </div>

        <ArrowRight
          aria-hidden
          className="text-muted-foreground mx-auto size-5 rotate-90 md:rotate-0"
        />

        {/* Where it goes */}
        <div className="space-y-2">
          <div
            className="rounded-xl border-2 p-3"
            style={{ borderColor: ACCENT }}
          >
            <p className="text-sm font-semibold">Night Deck’s own AI</p>
            <p className="text-muted-foreground mt-0.5 text-xs">
              Almost everything. It gets “faster”, exactly as typed.
            </p>
          </div>
          <div className="border-muted-foreground/40 rounded-xl border border-dashed p-3">
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              <Sparkles
                aria-hidden
                className="size-3.5"
                style={{ color: ACCENT }}
              />
              Your agent
            </p>
            <p className="text-muted-foreground mt-0.5 text-xs">
              Only requests for the frame: “open Calendar”, settings,
              permissions, memory.
            </p>
          </div>
        </div>
      </div>
    </figure>
  );
}
