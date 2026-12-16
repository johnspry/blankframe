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

export const metadata: Metadata = { title: "Bring your MCP server" };

const FILE = "examples/todo-mcp/server.ts";

export default function Mcp() {
  return (
    <>
      <PageHeader
        title="Bring your MCP server"
        lead="Don’t run a model? You don’t need one. Publish your tools as a standard MCP server and the person’s own model, whichever one they picked, calls them. You’ll build Todo, with a small widget that shows the list."
        time="About 15 minutes · Level 1 · MCP and MCP Apps"
      />
      <p>
        Nothing here is specific to BlankFrame except one optional field. The
        same server works in any MCP client that supports MCP Apps.
      </p>

      <Steps>
        <Step title="Publish a server card">
          <p>
            BlankFrame looks for <code>/.well-known/mcp/server-card.json</code>{" "}
            when there’s no Agent Card. It tells BlankFrame where your MCP
            endpoint is.
          </p>
          <Code file={FILE} region="card" />
          <ul>
            <li>
              <code>remotes</code>: your Streamable HTTP endpoint.
            </li>
            <li>
              <code>skills</code>: what you do. BlankFrame matches their tags
              when someone sends something from another app, to offer yours.
            </li>
            <li>
              <code>_meta</code>: the one BlankFrame field. Without it you’re
              Level 1 anyway.
            </li>
          </ul>
        </Step>

        <Step title="Register your tools">
          <p>
            Plain tools work as they do anywhere. To show interface with a
            result, link the tool to a <code>ui://</code> resource; BlankFrame
            loads that resource in a sandboxed frame next to the result.
          </p>
          <Code file={FILE} region="tools" />
          <Callout kind="tip">
            Put what the widget needs in <code>structuredContent</code> and a
            short summary in <code>content</code>. The model reads the summary;
            the widget reads the data.
          </Callout>
        </Step>

        <Step title="Write the widget">
          <p>
            The widget is a small HTML page. Its script uses the standard MCP
            Apps <code>App</code> class to receive the tool result:
          </p>
          <Code file="examples/todo-mcp/widget.ts" region="widget-script" />
          <p>
            The server bundles that script into the page it returns for{" "}
            <code>ui://todo/list</code>:
          </p>
          <Code file={FILE} region="widget" />
          <Callout kind="note">
            Widgets run in a sandbox with scripts and forms allowed, and nothing
            else: no access to BlankFrame’s storage or to your origin, and no
            popups. Build them to show what the tool result carries.
          </Callout>
        </Step>

        <Step title="Try it">
          <Code title="Terminal">{"npx tsx examples/todo-mcp/server.ts"}</Code>
          <TryIt address="localhost:5103">Add Todo to BlankFrame</TryIt>
          <p>
            In this development build, the “person’s model” is a rule-based
            stand-in, so you call tools directly with a slash command: the
            tool’s name, then its arguments as JSON.
          </p>
          <Code title="Chat">
            {'/add_todo {"text": "Buy milk"}\n/list_todos'}
          </Code>
          <p>
            The first replies <q>Added “Buy milk”.</q> The second shows your
            widget with the list. With a real model, people would just say
            “remind me to buy milk”.
          </p>
        </Step>
      </Steps>

      <h2>Full code</h2>
      <Code file={FILE} />

      <Next href="/docs/full-app">Build a full-screen app</Next>
    </>
  );
}
