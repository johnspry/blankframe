import type { Metadata } from "next";
import Link from "next/link";
import { Callout, Code, PageHeader } from "@/components/docs/content";

export const metadata: Metadata = { title: "Get ready to ship" };

function Check({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span
        aria-hidden
        className="border-border mt-1 inline-block size-4 shrink-0 rounded border"
      />
      <span>{children}</span>
    </li>
  );
}

export default function Ship() {
  return (
    <>
      <PageHeader
        title="Get ready to ship"
        lead="Everything that worked on localhost, checked for the real world. Go through the list, then fix whatever the install screen still complains about."
      />
      <Callout kind="warning">
        Nothing to ship to yet. BlankFrame is a proof of concept, so this is the
        checklist a real launch would use, kept here so the design can be
        discussed. Please don’t deploy an app expecting people to reach it
        through BlankFrame.
      </Callout>

      <h2>Before you launch</h2>
      <ul className="!list-none space-y-3 !pl-0">
        <Check>
          <strong>Serve everything over HTTPS</strong>, and your audio stream
          over <code>wss://</code>. Local addresses only install in development.
        </Check>
        <Check>
          <strong>Check every token</strong>: issuer is BlankFrame’s origin,
          audience is <em>your</em> origin, signature from BlankFrame’s keys. On
          every HTTP request and every audio stream.
        </Check>
        <Check>
          <strong>Allow CORS for BlankFrame’s origin only</strong> on your agent
          endpoints. Cards can be public.
        </Check>
        <Check>
          <strong>Level 2: send the CSP header</strong> on your page and its
          scripts, with your production origins and BlankFrame’s production
          origin in <code>frame-ancestors</code>.
        </Check>
        <Check>
          <strong>Ask for less.</strong> Every scope you ask for is a line on
          the install screen. Make sure your app works when people untick the
          install ones.
        </Check>
        <Check>
          <strong>Ask before anything irreversible</strong> with an interrupt,
          not with a question in plain text.
        </Check>
        <Check>
          <strong>Sign your card</strong> (recommended). Any tampering with a
          signed card blocks the install.
        </Check>
        <Check>
          <strong>Publish a data deletion link</strong> (
          <code>dataDeletion</code> in your card). People see it when they
          remove your app.
        </Check>
      </ul>

      <h2>When the install screen says no</h2>
      <table>
        <thead>
          <tr>
            <th>What you see</th>
            <th>What to do</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <q>No Agent Card or MCP Server Card was found at that address.</q>
            </td>
            <td>
              Serve <code>/.well-known/agent-card.json</code> or{" "}
              <code>/.well-known/mcp/server-card.json</code>, with CORS open to
              everyone for those paths.
            </td>
          </tr>
          <tr>
            <td>
              <q>
                The app’s security policy is missing or broader than it
                declares.
              </q>
            </td>
            <td>
              <strong>Details for its developer</strong> on the install screen
              lists each problem. Send a CSP header on the page itself, remove
              wildcards and bare schemes, and list your origins exactly.
            </td>
          </tr>
          <tr>
            <td>
              <q>Apps must be served over HTTPS.</q>
            </td>
            <td>
              Only local addresses may use plain HTTP, and only in development.
            </td>
          </tr>
          <tr>
            <td>A warning that the address looks like another app</td>
            <td>
              The person already has an app at a similar address. Use your own
              domain; there’s nothing to register.
            </td>
          </tr>
          <tr>
            <td>Your agent returns 401</td>
            <td>
              Check the token’s audience is your origin exactly, including the
              port in development, and that you fetch keys from BlankFrame’s{" "}
              <code>/api/oidc/jwks</code>.
            </td>
          </tr>
          <tr>
            <td>A card doesn’t appear</td>
            <td>
              BlankFrame dropped A2UI it didn’t recognise. Check component names
              and properties against the basic catalog.
            </td>
          </tr>
          <tr>
            <td>
              <q>This thread already has a run in progress.</q>
            </td>
            <td>
              Wait for <code>RUN_FINISHED</code> before starting the next run,
              or use <code>defineBlocks</code>, which queues for you.
            </td>
          </tr>
        </tbody>
      </table>

      <h2>Test it automatically</h2>
      <p>
        The examples are covered by end-to-end tests that do exactly what the
        guides tell you to. Copy the pattern for your own app:
      </p>
      <Code file="tests/e2e/examples.spec.ts" />
      <Callout kind="tip">
        Run them with <code>npm run test:e2e</code>. To use the Chrome you
        already have, set <code>PW_CHROME_CHANNEL=chrome</code>.
      </Callout>

      <p>
        Need a field or method these guides didn’t cover? See the{" "}
        <Link href="/docs/reference">quick reference</Link>, or the full
        developer guide in the repository.
      </p>
    </>
  );
}
