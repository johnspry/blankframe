// Minimal RFC 6902 JSON Patch, for AG-UI STATE_DELTA events. Returns a new
// document; never mutates the input. Throws on any invalid operation, so a
// bad delta can't leave state half-applied.

export type PatchOp =
  | { op: "add" | "replace" | "test"; path: string; value: unknown }
  | { op: "remove"; path: string }
  | { op: "move" | "copy"; from: string; path: string };

function parsePointer(pointer: string): string[] {
  if (pointer === "") return [];
  if (!pointer.startsWith("/"))
    throw new Error(`Invalid JSON pointer: ${pointer}`);
  return pointer
    .slice(1)
    .split("/")
    .map((s) => s.replace(/~1/g, "/").replace(/~0/g, "~"));
}

function clone<T>(v: T): T {
  return v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T);
}

function getAt(doc: unknown, tokens: string[]): unknown {
  let cur = doc;
  for (const t of tokens) {
    if (Array.isArray(cur)) {
      const i = Number(t);
      if (!Number.isInteger(i) || i < 0 || i >= cur.length)
        throw new Error(`Path not found: /${tokens.join("/")}`);
      cur = cur[i];
    } else if (
      typeof cur === "object" &&
      cur !== null &&
      Object.prototype.hasOwnProperty.call(cur, t)
    ) {
      cur = (cur as Record<string, unknown>)[t];
    } else {
      throw new Error(`Path not found: /${tokens.join("/")}`);
    }
  }
  return cur;
}

function parentOf(doc: unknown, tokens: string[]): [unknown, string] {
  if (!tokens.length)
    throw new Error("Operation on the root needs special handling");
  return [getAt(doc, tokens.slice(0, -1)), tokens[tokens.length - 1]];
}

function add(doc: unknown, tokens: string[], value: unknown): unknown {
  if (!tokens.length) return value;
  const [parent, key] = parentOf(doc, tokens);
  if (Array.isArray(parent)) {
    const i = key === "-" ? parent.length : Number(key);
    if (!Number.isInteger(i) || i < 0 || i > parent.length)
      throw new Error(`Bad array index: ${key}`);
    parent.splice(i, 0, value);
  } else if (typeof parent === "object" && parent !== null) {
    (parent as Record<string, unknown>)[key] = value;
  } else {
    throw new Error("Cannot add to a non-container");
  }
  return doc;
}

function remove(doc: unknown, tokens: string[]): unknown {
  if (!tokens.length) return undefined;
  getAt(doc, tokens);
  const [parent, key] = parentOf(doc, tokens);
  if (Array.isArray(parent)) parent.splice(Number(key), 1);
  else delete (parent as Record<string, unknown>)[key];
  return doc;
}

function deepEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function applyPatch<T>(document: T, ops: PatchOp[]): T {
  let doc: unknown = clone(document);
  for (const op of ops) {
    const tokens = parsePointer(op.path);
    switch (op.op) {
      case "add":
        doc = add(doc, tokens, clone(op.value));
        break;
      case "remove":
        doc = remove(doc, tokens);
        break;
      case "replace":
        if (!tokens.length) {
          doc = clone(op.value);
          break;
        }
        doc = add(remove(doc, tokens), tokens, clone(op.value));
        break;
      case "move": {
        const from = parsePointer(op.from);
        const value = getAt(doc, from);
        doc = add(remove(doc, from), tokens, value);
        break;
      }
      case "copy":
        doc = add(doc, tokens, clone(getAt(doc, parsePointer(op.from))));
        break;
      case "test":
        if (!deepEqual(getAt(doc, tokens), op.value))
          throw new Error(`Test failed at ${op.path}`);
        break;
      default:
        throw new Error(`Unknown patch op: ${(op as { op: string }).op}`);
    }
  }
  return doc as T;
}
