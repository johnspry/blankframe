import { publicOrigin } from "@/lib/server/public-origin";
import { buildBrief } from "@/components/docs/ai-brief";
import { textResponse } from "@/components/docs/ai-sources";

export function GET(req: Request) {
  return textResponse(buildBrief(publicOrigin(req)));
}
