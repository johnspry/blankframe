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

export const metadata: Metadata = { title: "Build a full-screen app" };

const SERVER = "examples/focus-timer/server.ts";
const PAGE = "examples/focus-timer/page.ts";

export default function FullApp() {
  return (
    <>
      <PageHeader
        title="Build a full-screen app"
        lead="Your product has its own look, and you’re keeping it. You’ll build Focus timer: your page fills the app area, your agent sets the timer, and BlankFrame remembers the timer’s state between turns."
        time="About 25 minutes · Level 2 · SDK and building blocks"
      />
      <p>
        At Level 2 your page fills the screen. BlankFrame adds only the input
        bar and a faint menu icon at the top left, so leave room for them. Your
        page stays loaded when people switch to another service, and one
        interface dissolves into the next with no reload.
      </p>

      <Steps>
        <Step title="Point the card at your page">
          <p>
            Set <code>level: 2</code> and give the address of your page in{" "}
            <code>ui.entry</code>. Here the page and the agent share an origin,
            which keeps the security policy short.
          </p>
          <Code file={SERVER} region="card" />
          <p>
            The <code>audio</code> field and the runtime scopes are used in
            later guides; you can leave them out for now.
          </p>
        </Step>

        <Step title="Send a Content-Security-Policy header">
          <p>
            Before installing a Level 2 app, BlankFrame fetches your page and
            reads its CSP. It blocks the install unless the policy lets
            BlankFrame frame you and limits where your page can connect to the
            places your card declared.
          </p>
          <Code file={SERVER} region="csp" />
          <ul>
            <li>
              <code>frame-ancestors</code> must include BlankFrame’s origin.
            </li>
            <li>
              <code>connect-src</code> and <code>frame-src</code> (or{" "}
              <code>default-src</code>) may list only your own origin, your
              agent, your audio stream and your declared{" "}
              <code>ui.allowedOrigins</code>. No wildcards, no bare{" "}
              <code>https:</code>.
            </li>
          </ul>
          <Code file={SERVER} region="serve" />
          <Callout kind="tip">
            When the policy is right, the install screen lets you add the app.
            When it isn’t, <strong>Details for its developer</strong> lists each
            problem, such as which directive allows more than your card
            declares.
          </Callout>
        </Step>

        <Step title="Connect your page to BlankFrame">
          <p>
            Your page talks to BlankFrame through the SDK, a thin layer over the
            standard MCP Apps <code>App</code> class. The building blocks add{" "}
            <code>&lt;bf-transcript&gt;</code>, which you can style or replace,
            and connect BlankFrame’s input bar to your agent.
          </p>
          <Code file={PAGE} region="connect" />
          <Callout kind="note">
            The SDK and blocks aren’t on npm yet. In this repository, import
            them from <code>packages/sdk</code> and <code>packages/blocks</code>{" "}
            and bundle your page, as the example does.
          </Callout>
          <p>
            Runs go through BlankFrame rather than straight to your server.
            That’s how the person keeps a local history, how shared context
            reaches your agent, and how the frame knows what’s happening.
          </p>
        </Step>

        <Step title="Keep state in the conversation, not on your server">
          <p>
            Your agent sends <code>STATE_SNAPSHOT</code> for the whole state, or{" "}
            <code>STATE_DELTA</code> as a JSON Patch. BlankFrame stores it per
            thread and sends it back as <code>state</code> on the next run, so
            your agent can stay stateless.
          </p>
          <Code file={SERVER} region="agent" />
          <p>Your page receives the same events and draws from them:</p>
          <Code file={PAGE} region="state" />
          <Callout kind="warning">
            One run per thread at a time. Start the next turn after you’ve seen{" "}
            <code>RUN_FINISHED</code> or <code>RUN_ERROR</code>.{" "}
            <code>defineBlocks</code> queues for you.
          </Callout>
        </Step>

        <Step title="Make the input bar yours">
          <p>
            People type, talk and attach files through one bar that BlankFrame
            draws. It’s how BlankFrame knows whether a message is for you or for
            the person’s agent, so it’s always there. You can move it, resize it
            and restyle it.
          </p>
          <Code file={PAGE} region="input" />
          <Callout kind="warning">
            Don’t add your own free-form input to an AI. If you have a chat,
            keep the whole history and draw it however you like, and take the
            input from the bar. Your buttons, sliders, forms and search fields
            are yours as usual.
          </Callout>
        </Step>

        <Step title="Try it">
          <Code title="Terminal">
            {"npx tsx examples/focus-timer/server.ts"}
          </Code>
          <TryIt address="localhost:5104">Add Focus timer to BlankFrame</TryIt>
          <ol>
            <li>
              On the install screen, click <strong>Add app</strong>. If it’s
              greyed out, your security policy needs fixing.
            </li>
            <li>
              Type <em>start 15 minutes</em>. The clock starts and the status
              changes to <q>Focusing</q>.
            </li>
            <li>
              Type <em>pause</em>. The status goes back to <q>Ready</q>: the
              agent changed the state, and your page redrew.
            </li>
          </ol>
        </Step>
      </Steps>

      <h2>Full code</h2>
      <Code file={SERVER} />
      <Code file={PAGE} />

      <Next href="/docs/context">Use what people share</Next>
    </>
  );
}
