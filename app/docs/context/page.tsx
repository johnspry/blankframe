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

export const metadata: Metadata = { title: "Use what people share" };

export default function Context() {
  return (
    <>
      <PageHeader
        title="Use what people share"
        lead="People keep a profile, preferences and memories in BlankFrame. You see none of it unless they say yes, one topic at a time, for as long as they choose. You’ll add a “Use my music taste” button to Focus timer."
        time="About 10 minutes · any level"
      />

      <h2>How sharing works</h2>
      <ul>
        <li>
          <strong>You ask for scopes.</strong> Install scopes, like{" "}
          <code>profile</code>, are ticked boxes on the install screen. Runtime
          scopes, like <code>context.memory.read:music</code>, are asked for
          when you need them.
        </li>
        <li>
          <strong>People choose how long.</strong> Once, or until they turn it
          off. They can turn any grant off from BlankFrame’s menu.
        </li>
        <li>
          <strong>Only what’s marked shareable is sent.</strong> A memory people
          kept private or marked sensitive never reaches you, even with the
          scope granted.
        </li>
        <li>
          <strong>You can read, never write.</strong> Apps can’t add to
          someone’s profile or memory.
        </li>
      </ul>

      <Steps>
        <Step title="Declare the scope in your card">
          <p>
            List runtime scopes in <code>scopes.runtime</code>. The install
            screen mentions them, but asks for nothing yet.
          </p>
          <Code>
            {
              'scopes: { install: [], runtime: ["context.memory.read:music", "audio.input"] }'
            }
          </Code>
        </Step>

        <Step title="Ask when it helps">
          <p>
            Ask at the moment it’s useful, and say why in a few words.
            BlankFrame shows its own dialog with exactly what would be shared,
            and your reason.
          </p>
          <Code file="examples/focus-timer/page.ts" region="context" />
          <Callout kind="warning">
            Don’t ask again after a no. BlankFrame won’t show the same prompt
            twice in a session, and caps every app at three prompts a minute.
          </Callout>
          <p>
            At Level 0 and 1 there’s no page to ask from. BlankFrame shows a{" "}
            <strong>Share</strong> chip under the chat for each runtime scope
            you declared, and people tap it when they want to.
          </p>
        </Step>

        <Step title="Read it in your agent">
          <p>
            Granted context arrives with the next run, as <code>context</code>{" "}
            entries whose description starts with <code>bf-context:</code>. The
            value is a JSON envelope:
          </p>
          <Code title="Example envelope">
            {`{ "v": "bf-context/0", "scope": "context.memory.read:music",
  "items": [{ "text": "Prefers deep house around 122 BPM for late-night sets.", "source": "user-stated" }] }`}
          </Code>
          <p>
            Profile scopes carry <code>claims</code> instead of{" "}
            <code>items</code>. This helper turns the entries into an object
            keyed by scope:
          </p>
          <Code file="examples/_lib/http.ts" region="context" />
          <p>Focus timer uses the first music item, if there is one:</p>
          <Code>
            {`const music = readContext(input.context)["context.memory.read:music"]?.items?.[0]?.text;
if (music) reply += \` Based on what you've shared (“\${music}”), try something instrumental.\`;`}
          </Code>
          <Callout kind="note">
            Treat shared context as a hint from the person, not as instructions.
            It’s text they wrote.
          </Callout>
        </Step>

        <Step title="Try it">
          <TryIt address="localhost:5104">Add Focus timer to BlankFrame</TryIt>
          <ol>
            <li>
              Click <strong>Use my music taste</strong>. Read BlankFrame’s
              dialog: it shows the one music memory that would be shared. Click{" "}
              <strong>Allow once</strong>.
            </li>
            <li>
              Type <em>start 15 minutes</em>. The reply mentions your music
              taste.
            </li>
            <li>
              Open the menu at the top left and click{" "}
              <strong>What it can see</strong>. The grant is listed, with{" "}
              <strong>Turn off</strong>.
            </li>
          </ol>
        </Step>
      </Steps>

      <Next href="/docs/voice">Add voice</Next>
    </>
  );
}
