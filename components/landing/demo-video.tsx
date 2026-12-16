"use client";

// The recording of the real app (made by `npm run video`). Plays muted and
// looping; with reduced motion it shows the poster and offers controls instead.

import { useEffect, useRef, useState } from "react";

export function DemoVideo() {
  const ref = useRef<HTMLVideoElement>(null);
  const [still, setStill] = useState(false);

  useEffect(() => {
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    setStill(reduce);
    if (!reduce) void ref.current?.play().catch(() => setStill(true));
  }, []);

  return (
    <figure>
      <div className="border-border bg-background overflow-hidden rounded-2xl border shadow-2xl">
        <div
          aria-hidden
          className="border-border flex items-center gap-1.5 border-b px-4 py-2.5"
        >
          <span className="bg-muted-foreground/30 size-2.5 rounded-full" />
          <span className="bg-muted-foreground/30 size-2.5 rounded-full" />
          <span className="bg-muted-foreground/30 size-2.5 rounded-full" />
          <span className="bg-muted text-muted-foreground mx-auto rounded-md px-3 py-0.5 text-xs">
            BlankFrame
          </span>
        </div>
        <video
          ref={ref}
          className="bg-muted block aspect-[1440/900] w-full"
          src="/landing/demo.webm"
          poster="/landing/demo-poster.jpg"
          muted
          loop
          playsInline
          preload="metadata"
          controls={still}
          aria-label="BlankFrame in use. Asked to open Night Deck and play something, the frame opens Night Deck and passes it the request; asked for faster, Night Deck's own AI speeds up. Asked to open Trip planner, the frame switches; Trip planner's AI plans a trip to Japan. Asked to send the itinerary to the calendar, the frame hands it to Calendar."
        />
      </div>
      <figcaption className="text-muted-foreground mt-3 text-sm">
        The real app, with demo services. Ask to open or send something, and the
        frame switches services. Everything else goes straight to the service on
        screen.
      </figcaption>
    </figure>
  );
}
