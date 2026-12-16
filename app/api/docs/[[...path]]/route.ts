// Read-only docs for AIs and tools. Public on purpose, like the /docs pages:
// it serves only the guide and the example source listed in ai-sources.ts.

import { publicOrigin } from "@/lib/server/public-origin";
import { buildBrief } from "@/components/docs/ai-brief";
import {
  AI_HEADERS,
  guideSections,
  listSources,
  readServedSource,
  textResponse,
} from "@/components/docs/ai-sources";

export async function GET(
  req: Request,
  ctx: { params: Promise<{ path?: string[] }> },
) {
  const origin = publicOrigin(req);
  const [kind, ...rest] = (await ctx.params).path ?? [];
  const name = rest.join("/");

  if (kind === undefined) {
    return Response.json(
      {
        name: "BlankFrame",
        summary:
          "A web app that hosts AI apps the way a web browser hosts websites. Apps own their agent and interface; BlankFrame owns the frame; the person owns their data.",
        status:
          "mock phase: runs locally, with mock apps and a rule-based stand-in for the person's model",
        hostOrigin: origin,
        brief: buildBrief(origin),
        links: {
          humans: `${origin}/docs`,
          ai: `${origin}/docs/ai`,
          brief: `${origin}/llms.txt`,
          full: `${origin}/llms-full.txt`,
          mcp: `${origin}/api/mcp`,
          jwks: `${origin}/api/oidc/jwks`,
        },
        guide: guideSections(origin).map((s) => ({
          id: s.id,
          title: s.title,
          url: `${origin}/api/docs/guide/${s.id}`,
        })),
        sources: listSources().map((file) => ({
          file,
          url: `${origin}/api/docs/source/${file}`,
        })),
      },
      { headers: AI_HEADERS },
    );
  }

  if (kind === "guide") {
    const section = guideSections(origin).find((s) => s.id === name);
    if (section) return textResponse(section.markdown);
  }
  if (kind === "source") {
    const source = readServedSource(name, origin);
    if (source !== undefined)
      return textResponse(
        source,
        name.endsWith(".md") ? "text/markdown" : "text/plain",
      );
  }
  return Response.json(
    { error: "Not found. See /api/docs for what's available." },
    { status: 404, headers: AI_HEADERS },
  );
}
