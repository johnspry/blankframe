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

export const metadata: Metadata = { title: "Add voice" };

const SERVER = "examples/focus-timer/server.ts";

export default function Voice() {
  return (
    <>
      <PageHeader
        title="Add voice"
        lead="Let people talk to your app. BlankFrame owns the microphone: it asks, shows a red indicator people can pause or stop, and streams the audio to your server. You turn the audio into text and replies."
        time="About 15 minutes · Level 2 · bf-audio/0"
      />
      <p>
        Your page never calls <code>getUserMedia</code>. That’s deliberate:
        whatever your interface does, the microphone stays visible and easy to
        turn off.
      </p>

      <Steps>
        <Step title="Declare audio in your card">
          <p>
            Add an <code>audio</code> field with your WebSocket address, and ask
            for <code>audio.input</code> at runtime:
          </p>
          <Code>
            {`audio: { input: ["stream"], formats: ["pcm16"], stream: "ws://localhost:5104/audio" },
scopes: { install: [], runtime: ["audio.input"] },`}
          </Code>
          <p>
            Add the stream’s origin to your CSP’s <code>connect-src</code> too,
            or the install check fails.
          </p>
        </Step>

        <Step title="Accept the stream and check the token">
          <p>
            BlankFrame opens a WebSocket with the <code>bf-audio.v0</code>{" "}
            subprotocol. Then:
          </p>
          <ol>
            <li>
              Check the <code>Origin</code> header is BlankFrame’s.
            </li>
            <li>
              The <strong>first message</strong> is text:{" "}
              <code>{'{ "type": "start", "token": "…", … }'}</code>. Verify the
              token exactly as for HTTP. It’s never in the URL.
            </li>
            <li>
              Audio follows straight away as <strong>binary frames</strong>:
              16-bit PCM, 16 kHz mono, 20 ms each. Drop them until the token
              checks out.
            </li>
            <li>
              Send <code>transcript</code> messages back, partial (
              <code>final: false</code>) and final.
            </li>
          </ol>
          <Code file={SERVER} region="audio" />
          <Callout kind="tip">
            This is where your speech-to-text goes. The example pretends: after
            a second of audio it “hears” <q>start 10 minutes</q>.
          </Callout>
          <p>
            To stop the mic with a message, send{" "}
            <code>{'{ "type": "error", "code": "…", "message": "…" }'}</code>.
            BlankFrame shows your message to the person.
          </p>
        </Step>

        <Step title="Turn transcripts into turns">
          <p>
            BlankFrame forwards your transcripts to your page. Focus timer runs
            each final one as a turn on the same thread as what’s typed, so
            voice and typing share the timer state.
          </p>
          <Code file="examples/focus-timer/page.ts" region="voice" />
          <p>
            The microphone is on BlankFrame’s input bar. BlankFrame sends you
            the raw audio and never transcribes it for you.
          </p>
        </Step>

        <Step title="Try it">
          <TryIt address="localhost:5104">Add Focus timer to BlankFrame</TryIt>
          <ol>
            <li>
              Click the microphone on the input bar, then{" "}
              <strong>Allow once</strong> in BlankFrame’s dialog.
            </li>
            <li>
              The red mic indicator appears above the input bar, outside your
              page.
            </li>
            <li>
              After a moment, <q>start 10 minutes</q> appears in the transcript,
              the agent answers, and the timer starts.
            </li>
          </ol>
        </Step>
      </Steps>

      <Next href="/docs/ship">Get ready to ship</Next>
    </>
  );
}
