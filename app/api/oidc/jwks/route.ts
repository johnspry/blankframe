import { keys } from "@/lib/server/oidc";

// Public keys apps use to verify BlankFrame tokens (spec §10.1).
export async function GET() {
  const { publicJwk } = await keys();
  return Response.json(
    { keys: [publicJwk] },
    {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "public, max-age=300",
      },
    },
  );
}
