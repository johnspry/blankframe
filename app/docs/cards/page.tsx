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

export const metadata: Metadata = { title: "Show a card in the chat" };

const FILE = "examples/forecast-agent/server.ts";

export default function Cards() {
  return (
    <>
      <PageHeader
        title="Show a card in the chat"
        lead="Text is fine until it isn’t. You’ll build Forecast, an agent that answers “weather in Lisbon” with a five-day card. You describe the card; BlankFrame draws it in its own style, so it fits whatever theme and text size the person chose."
        time="About 10 minutes · Level 1 · A2UI"
      />
      <p>
        This builds on <a href="/docs/first-app">Build your first app</a>: same
        card, same token check, same event stream. Only two things change.
      </p>

      <Steps>
        <Step title="Say you’re Level 1">
          <p>
            In the card’s extension params, set <code>level: 1</code>. This app
            asks for nothing, so both scope lists are empty.
          </p>
          <Code file={FILE} region="level" />
        </Step>

        <Step title="Describe the card with A2UI">
          <p>
            <a href="https://a2ui.org">A2UI</a> describes interface as data, not
            code. You send three messages: create a surface, list its
            components, and fill in the data the components read.
          </p>
          <Code file={FILE} region="a2ui" />
          <ul>
            <li>
              Components are a flat list. Each one names its children by{" "}
              <code>id</code>, and <code>root</code> is where drawing starts.
            </li>
            <li>
              <code>{'{ "@path": "/title" }'}</code> binds a value to the data
              model, so you can update the data later without resending
              components.
            </li>
            <li>
              The catalog is A2UI’s basic one: Card, Column, Row, Text, Button,
              TextField and friends.
            </li>
          </ul>
          <Callout kind="warning">
            BlankFrame checks every message against the catalog and drops
            anything it doesn’t know. For example, <code>Text</code> accepts the{" "}
            <code>caption</code> and <code>body</code> variants only; an{" "}
            <code>h3</code> variant is rejected.
          </Callout>
        </Step>

        <Step title="Send it in the stream">
          <p>
            Send the messages as an AG-UI <code>CUSTOM</code> event named{" "}
            <code>a2ui</code>, in the same run as your text:
          </p>
          <Code file={FILE} region="send" />
          <Callout kind="tip">
            Using A2A instead of AG-UI? Send the same messages in a data part
            with media type <code>application/json+a2ui</code>.
          </Callout>
        </Step>

        <Step title="Try it">
          <Code title="Terminal">
            {"npx tsx examples/forecast-agent/server.ts"}
          </Code>
          <TryIt address="localhost:5102">Add Forecast to BlankFrame</TryIt>
          <p>
            Ask <em>weather in Lisbon</em>. The card appears under the reply,
            with a title and one row per day, in BlankFrame’s own type and
            colours. If the person uses dark mode or larger text, the card
            follows, because it’s BlankFrame drawing it.
          </p>
        </Step>
      </Steps>

      <h2>Full code</h2>
      <Code file={FILE} />

      <Next href="/docs/mcp">Bring your MCP server</Next>
    </>
  );
}
