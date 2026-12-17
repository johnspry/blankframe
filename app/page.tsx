import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import {
  ACCENT,
  Frame,
  LAYERS,
  type Inside,
  type Layer,
} from "@/components/landing/frame";
import { DemoVideo } from "@/components/landing/demo-video";
import { HeroFrame } from "@/components/landing/hero-frame";
import { RouteFlow } from "@/components/landing/route-flow";
import { StoryFrame } from "@/components/landing/story-frame";
import { PocNotice } from "@/components/site/poc-notice";
import { DISCUSSIONS_URL, REPO_URL } from "@/lib/site";

export const metadata: Metadata = {
  title: {
    absolute: "BlankFrame: one frame for you, a blank for every service",
  },
  description:
    "An open source AI interface. The frame is yours: memory, context and your agent. The blank is the service's: it draws whatever it likes.",
};

const FRAME_LAYERS: { layer: Layer; text: string; soon?: string }[] = [
  {
    layer: "context",
    text: "Your profile and preferences, kept on your device. A service sees only what you allow.",
  },
  {
    layer: "memory",
    text: "Remembers what matters from your conversations. Nothing is kept until you say so.",
  },
  {
    layer: "coordination",
    text: "All your services in one place. Switch between them, and hand things from one to the next.",
    soon: "Coming: tasks across services, like “remind me every three months”.",
  },
  {
    layer: "agent",
    text: "One chat box in every service, restyled to fit. When a message is for the frame, your agent answers.",
  },
];

const BLANK_EXAMPLES: { inside: Inside; text: string }[] = [
  { inside: "chat", text: "Just a chat" },
  { inside: "cards", text: "Chat with your own cards" },
  { inside: "deck", text: "Your whole interface" },
];

const STANDARDS: { name: string; role: string; href: string }[] = [
  { name: "MCP", role: "Tools", href: "https://modelcontextprotocol.io" },
  {
    name: "MCP Apps",
    role: "Interfaces",
    href: "https://github.com/modelcontextprotocol/ext-apps",
  },
  { name: "A2UI", role: "Cards", href: "https://a2ui.org" },
  { name: "AG-UI", role: "Conversations", href: "https://docs.ag-ui.com" },
  { name: "A2A", role: "Agent to agent", href: "https://a2a-protocol.org" },
  {
    name: "OpenID Connect",
    role: "Sign-in and profile",
    href: "https://openid.net/connect/",
  },
];

/** The open standards BlankFrame is built around, shown up front. */
function Standards() {
  return (
    <div className="mx-auto mt-8 max-w-3xl">
      <p className="text-muted-foreground text-xs font-medium">
        Built on emerging open standards
      </p>
      <ul className="mt-3 flex flex-wrap justify-center gap-2">
        {STANDARDS.map((s) => (
          <li key={s.name}>
            <a
              href={s.href}
              target="_blank"
              rel="noreferrer"
              className="border-border hover:bg-muted flex items-baseline gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors"
            >
              <span className="font-semibold">{s.name}</span>
              <span className="text-muted-foreground text-xs">{s.role}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Wordmark({ size = "lg" }: { size?: "lg" | "sm" }) {
  return (
    <span
      className={`font-semibold tracking-tight ${size === "lg" ? "text-2xl sm:text-3xl" : "text-lg"}`}
    >
      <span className="text-muted-foreground">Blank</span>
      <span style={{ color: ACCENT }}>Frame</span>
    </span>
  );
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-muted-foreground text-xs font-semibold tracking-widest uppercase">
      {children}
    </p>
  );
}

export default function Welcome() {
  return (
    <div className="bg-background text-foreground min-h-dvh">
      <PocNotice />
      <header className="mx-auto flex max-w-6xl items-center gap-6 px-6 py-5">
        <Wordmark />
        <nav className="ml-auto flex items-center gap-5 text-sm">
          <Link
            href="/docs"
            className="text-muted-foreground hover:text-foreground"
          >
            Docs
          </Link>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="text-muted-foreground hover:text-foreground"
          >
            GitHub
          </a>
          <Link
            href="/demo"
            className="rounded-full px-4 py-1.5 font-medium text-white"
            style={{ background: ACCENT }}
          >
            Try the demo
          </Link>
        </nav>
      </header>

      <main>
        {/* The real app, first */}
        <section className="mx-auto max-w-5xl px-6 pt-6 text-center sm:pt-10">
          <DemoVideo />
        </section>

        {/* Hero */}
        <section className="mx-auto max-w-6xl px-6 pt-16 pb-20 text-center sm:pt-20">
          <Eyebrow>Open source AI interface</Eyebrow>
          <h1 className="mx-auto mt-4 max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-6xl">
            A <span className="text-muted-foreground">blank</span> for every
            service.
            <br />A <span style={{ color: ACCENT }}>frame</span> that’s yours.
          </h1>
          <p className="text-muted-foreground mx-auto mt-5 max-w-2xl text-lg text-pretty">
            Each service decides what you see, or uses the ready-made chat.
            Behind the screen, your memory, your context and your agent stay the
            same, wherever you go.
          </p>
          <Standards />
          <div className="mx-auto mt-12 max-w-4xl">
            <HeroFrame />
          </div>
        </section>

        {/* The name */}
        <section className="border-border bg-muted/40 border-y">
          <div className="mx-auto grid max-w-6xl gap-10 px-6 py-20 lg:grid-cols-2">
            <div>
              <Eyebrow>For developers</Eyebrow>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight">
                <span className="text-muted-foreground">Blank:</span> the middle
                is yours
              </h2>
              <p className="text-muted-foreground mt-3">
                Design everything on screen and restyle the chat box to match,
                or use BlankFrame’s ready-made chat. Run your own AI, or use the
                person’s agent. Nobody else’s model sits in between.
              </p>
              <div className="mt-8 grid grid-cols-3 gap-3">
                {BLANK_EXAMPLES.map((e) => (
                  <figure key={e.inside}>
                    <Frame inside={e.inside} size="sm" quiet />
                    <figcaption className="text-muted-foreground mt-2 text-center text-xs">
                      {e.text}
                    </figcaption>
                  </figure>
                ))}
              </div>
            </div>

            <div>
              <Eyebrow>For people</Eyebrow>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight">
                <span style={{ color: ACCENT }}>Frame:</span> what’s behind it
                is yours
              </h2>
              <p className="text-muted-foreground mt-3">
                Four things that work behind every service, and come with you to
                the next.
              </p>
              <ul className="mt-8 space-y-3">
                {FRAME_LAYERS.map(({ layer, text, soon }) => {
                  const { icon: Icon, name } = LAYERS[layer];
                  return (
                    <li
                      key={layer}
                      className="bg-background ring-border flex gap-4 rounded-xl p-3 shadow-sm ring-1"
                    >
                      <div className="w-28 shrink-0">
                        <Frame inside="blank" size="sm" lit={[layer]} />
                      </div>
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 font-semibold">
                          <Icon
                            aria-hidden
                            className="size-4"
                            style={{ color: ACCENT }}
                          />
                          {name}
                        </p>
                        <p className="text-muted-foreground mt-0.5 text-sm">
                          {text}
                        </p>
                        {soon && (
                          <p className="text-muted-foreground mt-1 text-xs italic">
                            {soon}
                          </p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </section>

        {/* What happens to a message */}
        <section className="mx-auto max-w-6xl px-6 pt-20">
          <div className="mx-auto max-w-2xl text-center">
            <Eyebrow>For developers bringing their own AI</Eyebrow>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight">
              Your AI hears the person directly
            </h2>
            <p className="text-muted-foreground mt-3">
              The frame doesn’t answer for you, rewrite the message or pass it
              through another model. On the way, it works out by itself which
              way the message goes, without asking anyone.
            </p>
          </div>
          <div className="mt-10">
            <RouteFlow />
          </div>
          <p className="text-muted-foreground mx-auto mt-6 max-w-2xl text-center text-xs">
            If the person keeps conversations, their frame can later suggest
            memories from them, on their device. That never changes what reaches
            you, or when.
          </p>
        </section>

        {/* Even a full app has the frame behind it */}
        <section className="mx-auto max-w-6xl px-6 py-20">
          <div className="mx-auto max-w-2xl text-center">
            <Eyebrow>Not just their website</Eyebrow>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight">
              Even a full app has your frame behind it
            </h2>
            <p className="text-muted-foreground mt-3">
              When a service draws the whole screen, your frame is still behind
              it, doing its job.
            </p>
          </div>
          <div className="mt-12">
            <StoryFrame />
          </div>
        </section>

        {/* Next steps */}
        <section className="mx-auto grid max-w-6xl gap-4 px-6 pb-20 md:grid-cols-2">
          <Link
            href="/docs/first-app"
            className="group border-border hover:bg-muted/50 rounded-2xl border p-6 transition-colors"
          >
            <Eyebrow>Developers</Eyebrow>
            <p className="mt-2 flex items-center gap-2 text-xl font-semibold">
              Build for the blank{" "}
              <ArrowRight
                aria-hidden
                className="size-5 transition-transform group-hover:translate-x-1"
              />
            </p>
            <p className="text-muted-foreground mt-1 text-sm">
              See how an app would be built: your own design, and your own AI if
              you want it.
            </p>
          </Link>
          <Link
            href="/demo"
            className="group rounded-2xl p-6 text-white transition-opacity hover:opacity-95"
            style={{ background: ACCENT }}
          >
            <p className="text-xs font-semibold tracking-widest text-white/75 uppercase">
              Everyone
            </p>
            <p className="mt-2 flex items-center gap-2 text-xl font-semibold">
              Try the frame{" "}
              <ArrowRight
                aria-hidden
                className="size-5 transition-transform group-hover:translate-x-1"
              />
            </p>
            <p className="mt-1 text-sm text-white/80">
              A working demo with pretend services, right in your browser.
            </p>
          </Link>
        </section>

        {/* Open source: invite feedback and collaborators */}
        <section className="border-border bg-muted/40 border-t">
          <div className="mx-auto max-w-3xl px-6 py-16 text-center">
            <Eyebrow>Open source, and early</Eyebrow>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight">
              Help shape it
            </h2>
            <p className="text-muted-foreground mt-3">
              BlankFrame is a proof of concept, shared to find out whether the
              idea holds up. The most useful thing right now is your view: what
              would make you build for it, use it, or walk away?
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3 text-sm">
              <a
                href={DISCUSSIONS_URL}
                target="_blank"
                rel="noreferrer"
                className="rounded-full px-4 py-2 font-medium text-white"
                style={{ background: ACCENT }}
              >
                Join the discussion
              </a>
              <a
                href={REPO_URL}
                target="_blank"
                rel="noreferrer"
                className="border-border hover:bg-background rounded-full border px-4 py-2 font-medium"
              >
                Read the code and the spec
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-border border-t">
        <div className="text-muted-foreground mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-6 py-6 text-sm">
          <Wordmark size="sm" />
          <span>
            A proof of concept: pretend services, and a stand-in model for your
            agent.
          </span>
          <Link href="/docs" className="hover:text-foreground ml-auto">
            Docs
          </Link>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="hover:text-foreground"
          >
            GitHub
          </a>
        </div>
      </footer>
    </div>
  );
}
