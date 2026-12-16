// The demo services that ship with the mock phase. Locally they're on localhost; the
// hosted demo sets NEXT_PUBLIC_BF_APPS_HOST, and each app keeps its own port there.
const APPS_HOST = process.env.NEXT_PUBLIC_BF_APPS_HOST || "localhost";

/** True on the hosted demo, where only the demo services run. */
export const HOSTED_DEMO = APPS_HOST !== "localhost";

const at = (port: number) => `${APPS_HOST}:${port}`;

export const DEMO_APPS = [
  { url: at(4004), name: "Night Deck" },
  { url: at(4002), name: "Trip planner" },
  { url: at(4006), name: "Calendar" },
  { url: at(4003), name: "Notes" },
  { url: at(4001), name: "Echo" },
];
