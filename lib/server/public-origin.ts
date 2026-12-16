/**
 * BlankFrame's own origin as browsers see it. Behind a proxy (the hosted demo),
 * req.url can say http://localhost:3000, so BF_HOST_ORIGIN wins when it's set.
 */
export function publicOrigin(req: Request): string {
  return process.env.BF_HOST_ORIGIN ?? new URL(req.url).origin;
}
