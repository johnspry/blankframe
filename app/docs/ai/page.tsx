import type { Metadata } from "next";
import Link from "next/link";
import {
  CopyFullReference,
  EndpointTable,
  McpBlocks,
  OneLineBlock,
  PromptBlock,
} from "@/components/docs/ai-connect";
import { Callout, PageHeader } from "@/components/docs/content";

export const metadata: Metadata = {
  title: "For AI",
  description:
    "Give any AI what it needs to understand BlankFrame and build apps for it: a prompt to paste, plain-text endpoints and a full reference.",
};

export default function ForAi() {
  return (
    <>
      <PageHeader
        title="Connect an AI to BlankFrame"
        lead="Give any AI assistant or coding tool what it needs to explain how BlankFrame works and to build apps for it. Pick whichever way your AI can take in."
      />
      <p className="text-muted-foreground text-sm">
        If you’re an AI reading this page, go to{" "}
        <a href="/llms.txt">/llms.txt</a>.
      </p>
      <Callout kind="warning">
        BlankFrame is a proof of concept. These docs describe how building an
        app would work, so an AI can explain the idea or help you try it on your
        own computer. There’s no live BlankFrame to publish an app to yet.
      </Callout>

      <h2>Paste a prompt</h2>
      <p>
        This works anywhere you can paste text. Copy it, replace the last line
        with what you want to build, and send it.
      </p>
      <PromptBlock />

      <h2>Point it at the docs</h2>
      <p>If your AI can open links, this is all it needs:</p>
      <OneLineBlock />
      <p>
        Tools can also call these directly. They’re read-only and need no key.
        Each one allows requests from any origin.
      </p>
      <EndpointTable />

      <h2>Connect over MCP</h2>
      <p>
        If your AI tool supports MCP servers, add this one and the docs become
        tools it can call whenever it needs them. It’s a remote server using
        Streamable HTTP, with no sign-in. The config format differs between
        tools, so check yours if the example doesn’t work.
      </p>
      <McpBlocks />
      <table>
        <thead>
          <tr>
            <th>Tool</th>
            <th>What it does</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <code>get_brief</code>
            </td>
            <td>
              How the app works and what an app needs. The place to start.
            </td>
          </tr>
          <tr>
            <td>
              <code>list_docs</code>
            </td>
            <td>Lists the guide sections and source files.</td>
          </tr>
          <tr>
            <td>
              <code>read_guide_section</code>
            </td>
            <td>Reads one section of the developer guide.</td>
          </tr>
          <tr>
            <td>
              <code>read_source</code>
            </td>
            <td>Reads one runnable example, mock app or SDK file.</td>
          </tr>
          <tr>
            <td>
              <code>search_docs</code>
            </td>
            <td>Finds lines across the guide and the source files.</td>
          </tr>
        </tbody>
      </table>

      <Callout kind="warning">
        The links and the MCP server only work for an AI that can reach this
        site. If you’re reading this on your own copy at <code>localhost</code>,
        that means a tool on the same computer, such as a coding assistant. A
        chat AI hosted in the cloud can’t open them, so use the prompt or the
        full reference.
      </Callout>

      <h2>Hand over everything</h2>
      <p>
        For an AI that can’t open links and needs more than the prompt covers:
        this copies the brief, the whole developer guide and the code for the
        runnable examples and the SDK. It’s about 90 KB of text, so check that
        your AI accepts that much.
      </p>
      <CopyFullReference />

      <p className="text-muted-foreground mt-10 text-sm">
        Want the short version? See the <Link href="/docs">For humans</Link>{" "}
        tab.
      </p>
    </>
  );
}
