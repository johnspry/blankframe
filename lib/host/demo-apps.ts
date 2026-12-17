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

/** A demo app's id once added: its origin. */
export function demoAppId(app: { url: string }): string {
  return `${HOSTED_DEMO ? "https" : "http"}://${app.url}`;
}

/** These come already added for new visitors to the hosted demo (or locally with NEXT_PUBLIC_BF_PREINSTALL=1). */
export const PREINSTALLED = ["Night Deck", "Trip planner", "Calendar"];
export const PREINSTALL_DEMO_APPS =
  HOSTED_DEMO || process.env.NEXT_PUBLIC_BF_PREINSTALL === "1";
