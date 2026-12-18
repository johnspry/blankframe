// Decides, on send, who a message is for: the service on screen or the
// BlankFrame agent. This is a stand-in for Jev. It is deliberately small, pure
// and synchronous, so Jev can replace `routeInput` without the frame changing.
// Anything it doesn't recognise goes to the service.

export type Route =
  | { to: "service"; appId: string; text: string }
  | { to: "agent"; text: string };

export interface RouteContext {
  activeAppId?: string;
  activeName?: string;
  /** Names of the installed apps. */
  appNames: string[];
}

const ADDRESS =
  /^(?:localhost:\d+|[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d+)?)(?:\/\S*)?$/i;
const OPEN =
  /^(?:open|launch|go to|go back to|back to|switch to|take me to|start)\s+(?:the\s+)?(.+?)(?:\s+app)?(?:\s+(?:and|to|for)\s+(.+?))?[.!]?$/i;

function namesApp(phrase: string, names: string[]) {
  const p = phrase.trim().toLowerCase();
  if (!p) return false;
  return names.some((n) => {
    const name = n.toLowerCase();
    return (
      name === p ||
      name.split(/\s+/).includes(p) ||
      p === name.replace(/\s+/g, "")
    );
  });
}

const FRAME_REQUESTS: RegExp[] = [
  /\bmake (?:the frame|blankframe)\b/i,
  /\b(?:accent|colou?r scheme)\b/i,
  /\b(?:dark|light) (?:mode|theme)\b/i,
  /^how (?:long|much time)\b/i,
  /^what (?:can|does) .+ (?:see|know|access)\b/i,
  /^stop sharing\b/i,
  /^share (?:my )?.+ with\b/i,
  /^remember\b/i,
  /^forget\b/i,
  /what do you (?:know|remember) about me/i,
  /^when did .+ last\b/i,
  /^(?:what|which) apps\b/i,
  /^list (?:my )?apps\b/i,
  /^which app (?:can|could|will)\b/i,
];

export function routeInput(input: string, ctx: RouteContext): Route {
  const text = input.trim();
  const active = ctx.activeName;
  const service = (): Route =>
    ctx.activeAppId
      ? { to: "service", appId: ctx.activeAppId, text }
      : { to: "agent", text };

  // Adding a service by its address works from anywhere.
  if (ADDRESS.test(text)) return { to: "agent", text: `install ${text}` };
  const add = /^(?:add|install)\s+(\S+)$/i.exec(text);
  if (add && ADDRESS.test(add[1]))
    return { to: "agent", text: `install ${add[1]}` };

  // With nothing open, the only thing to talk to is the agent.
  if (!ctx.activeAppId) return { to: "agent", text };

  // "this app" means the one on screen, whoever ends up answering.
  const resolved = active
    ? text.replace(/\bthis (?:app|service)\b/gi, active)
    : text;

  if (active && /^close(?:\s+(?:this|it))?[.!]?$/i.test(text))
    return { to: "agent", text: `close ${active}` };
  const close = /^close\s+(?:the\s+)?(.+?)(?:\s+app)?[.!]?$/i.exec(resolved);
  if (close && namesApp(close[1], ctx.appNames))
    return { to: "agent", text: resolved };

  const open = OPEN.exec(resolved);
  if (open && namesApp(open[1], ctx.appNames)) {
    return {
      to: "agent",
      text: `open ${open[1]}${open[2] ? ` and ${open[2]}` : ""}`,
    };
  }

  const remove =
    /^(?:remove|uninstall)\s+(?:the\s+)?(.+?)(?:\s+app)?[.!]?$/i.exec(resolved);
  if (remove && namesApp(remove[1], ctx.appNames))
    return { to: "agent", text: resolved };

  const send =
    /^(?:send|move|put)\b.*\b(?:to|in|on)\s+(?:my\s+|the\s+)?(.+?)(?:\s+app)?[.!]?$/i.exec(
      resolved,
    );
  if (
    send &&
    namesApp(send[1], ctx.appNames) &&
    send[1].toLowerCase() !== active?.toLowerCase()
  )
    return { to: "agent", text: resolved };

  if (FRAME_REQUESTS.some((r) => r.test(resolved)))
    return { to: "agent", text: resolved };
  return service();
}
