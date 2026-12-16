export interface DocPage {
  href: string;
  title: string;
  blurb: string;
}

export const GUIDES: DocPage[] = [
  {
    href: "/docs/first-app",
    title: "Build your first app",
    blurb: "A chat agent BlankFrame can install, in about 100 lines.",
  },
  {
    href: "/docs/cards",
    title: "Show a card in the chat",
    blurb: "Return an A2UI card BlankFrame draws in its own style.",
  },
  {
    href: "/docs/mcp",
    title: "Bring your MCP server",
    blurb: "Let the person's own model use your tools, with a widget.",
  },
  {
    href: "/docs/full-app",
    title: "Build a full-screen app",
    blurb: "Your own page, your own agent, shared state.",
  },
  {
    href: "/docs/context",
    title: "Use what people share",
    blurb: "Ask for someone's name or preferences, and respect the answer.",
  },
  {
    href: "/docs/voice",
    title: "Add voice",
    blurb: "Use BlankFrame's microphone and stream audio to your server.",
  },
  {
    href: "/docs/ship",
    title: "Get ready to ship",
    blurb:
      "What a real launch would need: HTTPS, CORS, signing and the install checks.",
  },
];

export const SECTIONS: { title: string; pages: DocPage[] }[] = [
  { title: "Start", pages: [{ href: "/docs", title: "Overview", blurb: "" }] },
  { title: "Guides", pages: GUIDES },
  {
    title: "Look things up",
    pages: [{ href: "/docs/reference", title: "Quick reference", blurb: "" }],
  },
];
