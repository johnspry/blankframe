import { buildBrief } from "@/components/docs/ai-brief";
import { buildFullReference, textResponse } from "@/components/docs/ai-sources";

export function GET(req: Request) {
  const { origin } = new URL(req.url);
  return textResponse(buildFullReference(buildBrief(origin), origin));
}
