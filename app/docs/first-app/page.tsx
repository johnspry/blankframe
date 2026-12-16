import type { Metadata } from "next";
import {
  Callout,
  Code,
  Next,
  PageHeader,
  Step,
  Steps,
  TryIt,
} from "@/components/docs/content";

export const metadata: Metadata = { title: "Build your first app" };

const FILE = "examples/hello-agent/server.ts";

export default function FirstApp() {
  return (
    <>
      <PageHeader
        title="Build your first app"
        lead="You’ll build Hello agent: a chat agent that greets people by name and asks before doing anything it can’t undo. BlankFrame draws the chat; you write about 100 lines of server code."
        time="About 15 minutes · Level 0 · AG-UI"
      />

      <p>By the end you’ll know the three things every app needs:</p>
      <ul>
        <li>
          an <strong>app card</strong> at a well-known address, so BlankFrame
          knows what you are;
        </li>
        <li>
          an <strong>agent endpoint</strong> that streams replies;
        </li>
        <li>
          a <strong>token check</strong>, so only BlankFrame, on behalf of a
          person who added you, can call it.
        </li>
      </ul>

      <Steps>
        <Step title="Describe your app with a card">
          <p>
            When someone types your address, BlankFrame fetches{" "}
            <code>/.well-known/agent-card.json</code>. It’s a standard A2A Agent
            Card with one extension that tells BlankFrame how to talk to you.
          </p>
          <Code file={FILE} region="card" />
          <ul>
            <li>
              <code>mode: &quot;app-hosted&quot;</code>: you run the agent. (The
              other mode, where the person’s own model runs your tools, is in{" "}
              <a href="/docs/mcp">Bring your MCP server</a>.)
            </li>
            <li>
              <code>level: 0</code>: BlankFrame draws the chat.
            </li>
            <li>
              <code>scopes.install</code>: what you’d like to see.{" "}
              <code>profile</code> means the person’s name. They can untick it,
              so your app must work without it.
            </li>
          </ul>
        </Step>

        <Step title="Answer BlankFrame, and nobody else">
          <p>
            The card is public. Your agent endpoint isn’t: it only accepts
            requests from BlankFrame’s origin. These are the CORS headers the
            example sends:
          </p>
          <Code file="examples/_lib/http.ts" region="cors" />
        </Step>

        <Step title="Check the token on every request">
          <p>
            BlankFrame sends a signed token with each request. Check it against
            BlankFrame’s public keys, and make sure it was issued for{" "}
            <em>your</em> origin. A token meant for another app must never work
            on yours.
          </p>
          <Code file="examples/_lib/http.ts" region="verify" />
          <Callout kind="tip">
            <code>sub</code> in the token is a stable ID for this person in your
            app only. Two apps get two different IDs for the same person, so use
            it as your user key.
          </Callout>
        </Step>

        <Step title="Stream a reply">
          <p>
            Your agent speaks <a href="https://docs.ag-ui.com">AG-UI</a>:
            BlankFrame POSTs the conversation, and you stream events back. A run
            starts with <code>RUN_STARTED</code>, sends text, and ends with{" "}
            <code>RUN_FINISHED</code>.
          </p>
          <Code file={FILE} region="greet" title={`${FILE} · greeting`} />
          <p>
            The person’s name only arrives if they kept{" "}
            <strong>See your name…</strong> ticked when adding you. It comes in
            the request’s <code>context</code>, which this helper reads:
          </p>
          <Code file="examples/_lib/http.ts" region="context" />
          <p>Events go out as server-sent events:</p>
          <Code file="examples/_lib/http.ts" region="sse" />
        </Step>

        <Step title="Ask before anything you can’t undo">
          <p>
            To ask a yes-or-no question, end the run with an <em>interrupt</em>.
            BlankFrame shows the question with its own Yes and No buttons, so
            the person always knows it’s really asking them.
          </p>
          <Code file={FILE} region="interrupt" />
          <p>
            The answer starts a new run, with <code>resume</code> set:
          </p>
          <Code file={FILE} region="resume" />
        </Step>

        <Step title="Wire it to a server">
          <Code file={FILE} region="server" />
          <p>Start it on its own, or with the other examples:</p>
          <Code title="Terminal">
            {"npx tsx examples/hello-agent/server.ts"}
          </Code>
        </Step>

        <Step title="Add it and try it">
          <TryIt address="localhost:5101">Add Hello agent to BlankFrame</TryIt>
          <ol>
            <li>
              Sign in first (the menu icon at the top left), so BlankFrame has a
              name to share.
            </li>
            <li>
              Read the install screen: it shows your card’s name, address and
              the permissions you asked for. Click <strong>Add app</strong>.
            </li>
            <li>
              Say <em>hi there</em>. You should see{" "}
              <q>Hello, Sam! You said: hi there</q>.
            </li>
            <li>
              Say <em>reset</em>, then click <strong>Yes</strong> on the
              question. You should see <q>Done. Let’s start over.</q>
            </li>
          </ol>
          <Callout kind="note">
            Add it again with <strong>See your name…</strong> unticked (remove
            it first: open the menu, then click the bin icon next to it) and it
            greets you with a plain “Hello!”. That’s the case your app has to
            handle well.
          </Callout>
        </Step>
      </Steps>

      <h2>Full code</h2>
      <Code file={FILE} />

      <Next href="/docs/cards">Show a card in the chat</Next>
    </>
  );
}
