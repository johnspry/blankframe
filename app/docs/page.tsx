import type { Metadata } from "next";
import Link from "next/link";
import { Code, More } from "@/components/docs/content";
import { GUIDES } from "@/components/docs/nav";
import {
  AgentRoutes,
  AskSteps,
  ChoicesGrid,
  ComparisonCards,
  LockInDiagram,
  Screenshot,
  SharingFlow,
} from "@/components/docs/visuals";

export const metadata: Metadata = {
  title: { absolute: "For humans · BlankFrame docs" },
};

export default function DocsHome() {
  return (
    <>
      <header>
        <h1 className="text-4xl font-semibold tracking-tight">
          One AI interface. Any service.
        </h1>
        <p className="text-muted-foreground mt-3 text-lg">
          An open source interface for AI services, so you’re never locked in to
          one provider’s interface or models.
        </p>
      </header>
      <LockInDiagram />

      <h2>Your agent, on the model you choose</h2>
      <p>
        The interface has one overarching agent, and you pick its model. Each
        service decides how much to use it, right down to not at all.
      </p>
      <AgentRoutes />
      <p className="text-muted-foreground text-sm">
        Memory is separate: if you let it, your agent can use conversations
        stored on your device to suggest memories for you to keep.
      </p>

      <h2>For developers: your interface, your AI</h2>
      <p>
        People want a single interface. Here, you still control everything they
        see, and no other model has to sit between you and them.
      </p>
      <figure className="my-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <Screenshot
            src="/docs-images/night-deck.jpg"
            alt="Night Deck, a dark DJ interface with two turntables, filling the whole screen, with BlankFrame’s input bar restyled to match."
            width={1400}
            height={875}
            sizes="(min-width: 640px) 384px, 100vw"
          />
          <Screenshot
            src="/docs-images/calendar.jpg"
            alt="Calendar, a light month grid with a list of events beside it, in BlankFrame too, with the input bar restyled and moved to the corner."
            width={1400}
            height={875}
            sizes="(min-width: 640px) 384px, 100vw"
          />
        </div>
        <figcaption className="text-muted-foreground mt-2 text-sm">
          Both fill the screen and style the input bar their own way. Night Deck
          runs its own AI. Calendar uses the person’s agent.
        </figcaption>
      </figure>
      <h3>Two choices you make</h3>
      <p>
        Whose AI answers, and how much of the screen you draw, are separate
        decisions. Pick any square.
      </p>
      <ChoicesGrid />
      <p className="text-muted-foreground text-sm">
        Drawing the screen doesn’t mean running the AI. Calendar draws its whole
        page, but the person’s agent does the thinking: it calls Calendar’s
        tools, and Calendar’s page shows the results. BlankFrame never swaps
        your model if you bring your own AI, and if you use the person’s agent,
        you have no say in which model it runs.
      </p>
      <p>
        <Link href="/docs/first-app">Build your first app</Link> or{" "}
        <Link href="/docs/ai">get an AI to help</Link>.
      </p>

      <h2>For users: switch services, keep your context</h2>
      <p>
        Your personalisation belongs to you, and goes with you to whichever
        services you choose.
      </p>
      <figure className="my-5">
        <Screenshot
          src="/docs-images/share-context.jpg"
          alt="A BlankFrame dialog asks whether Night Deck can see one thing you've chosen to share about music, with buttons to refuse, allow once or always allow."
          width={1200}
          height={656}
          sizes="(min-width: 768px) 768px, 100vw"
        />
        <figcaption className="text-muted-foreground mt-2 text-sm">
          A music service asks for your taste in music. You see exactly what it
          would get.
        </figcaption>
      </figure>

      <h2>How sharing works</h2>
      <p>
        Nothing about you reaches an app unless two things are true: you’ve
        marked the item as shareable, and you’ve allowed that app to see it.
      </p>
      <SharingFlow />
      <p className="text-muted-foreground text-sm">
        The two are stored apart, so removing an app takes its permissions with
        it and leaves what you keep about yourself. Every delivery goes in the
        app’s activity log, “Allow once” lasts one turn, and turning either off
        stops anything more being sent.
      </p>
      <p>
        Permissions are asked for at the moment they’re needed, not all at once.
        An app can only ask for what it listed when you installed it; anything
        else is refused without bothering you.
      </p>
      <AskSteps />
      <p className="text-muted-foreground text-sm">
        Your agent can use everything in About you, sensitive items included:
        sensitive means never to apps. Menu →{" "}
        <strong>See and manage your data</strong> shows all of it, which apps
        can see each item, and every app’s activity log.
      </p>

      <h2>Your data stays with you</h2>
      <ul>
        <li>
          <strong>On your device, encrypted.</strong> There’s no password to
          type. It protects what’s stored, not someone using your computer while
          it’s unlocked.
        </li>
        <li>
          <strong>Removing a service removes its history.</strong> What you’ve
          kept about yourself stays.
        </li>
        <li>
          <strong>Take it with you.</strong> Download your profile or a
          service’s conversations, or bring a profile in from another
          BlankFrame.
        </li>
      </ul>

      <h2>Not another web browser</h2>
      <p>
        Browsers serve web apps. People are moving to a single AI interface, in
        their browser or as a desktop app. This is the open source one.
      </p>
      <ComparisonCards />

      <p className="text-muted-foreground text-sm">
        Early version: it runs on your computer with demo services. Your agent
        runs on a stand-in model, and choosing a real one isn’t built yet.
      </p>

      <h2>How it works</h2>
      <div className="border-border border-t">
        <More title="What BlankFrame’s own agents do">
          <p>
            <strong>Your agent</strong> is always one message away: anything you
            type or say goes through one input bar, and BlankFrame works out
            whether it’s for you or the service. It has its own conversation and
            a model you choose. It can open and remove services, change
            settings, and manage memory and permissions. Services can’t hide it,
            and they have no way to call it. If you say “open Night Deck and
            play something”, the service receives that text.
          </p>
          <p>
            <strong>Memory is separate from any service’s conversation.</strong>{" "}
            An analysis pass on your model reads transcripts stored on your
            device and suggests memories. It has no tools, and suggestions stay
            private until you confirm them. It’s off for each service until you
            turn it on, and services can’t opt out. Labels you set stay yours:
            on its own, the agent can only make things more private. (In this
            early version the analysis is built, but nothing starts it yet.)
          </p>
        </More>

        <More title="How your context moves between services">
          <p>
            Your profile, preferences and memories are stored on your device, in
            IndexedDB, apart from your history with each service. Both are
            encrypted, and each service’s history has its own key, destroyed
            when you remove it. A service asks for a scope, such as
            <code>context.memory.read:music</code>, and the browser shows
            exactly what would be shared. You choose once, or until you turn it
            off. Services can read what you grant, but never write to it. The
            data model, the encryption and its limits, and the export formats
            are described in <code>docs/data-architecture.md</code>.
          </p>
        </More>

        <More title="Which protocols each choice uses">
          <p>
            <strong>The person’s agent:</strong> your service is an MCP server,
            and the agent runs in the browser (browser-hosted).{" "}
            <strong>Your own AI:</strong> BlankFrame relays the conversation to
            your agent over AG-UI or A2A (app-hosted). <strong>Cards</strong>{" "}
            are MCP Apps or A2UI, and a page that draws everything is an MCP App
            that fills the screen.
          </p>
        </More>

        <More title="What it’s built on">
          <p>
            AG-UI or A2A for conversations, MCP for tools, MCP Apps and A2UI for
            interface. BlankFrame adds one optional card extension and a few
            optional bridge methods (<code>bf/*</code>). A service’s page still
            runs in other MCP Apps hosts, in a reduced form.
          </p>
        </More>

        <More title="Run it on your computer">
          <p>
            BlankFrame is a proof of concept. The{" "}
            <Link href="/demo">online demo</Link> shows the idea with pretend
            services. To build an example app against it, run your own copy:
          </p>
          <Code title="Terminal">{"npm install\nnpm run dev:all"}</Code>
          <p>
            Open <code>http://localhost:3000/demo</code>, open the menu at the
            top left, click <strong>Sign in</strong> (a practice account). Click
            the input box to add a demo service and see what to try. Amber
            labels explain what you’re looking at, and the <strong>Demo</strong>{" "}
            switch at the top right turns them off.
          </p>
          <ul>
            {GUIDES.map((g) => (
              <li key={g.href}>
                <Link href={g.href}>{g.title}</Link>: {g.blurb}
              </li>
            ))}
          </ul>
          <p>
            The <Link href="/docs/reference">quick reference</Link> has the
            tables you’ll reach for most. The full developer guide is at{" "}
            <code>docs/developer-guide.md</code>.
          </p>
        </More>
      </div>
    </>
  );
}
