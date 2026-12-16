// Record ids that sort in creation order, so an index scan returns events and
// messages in the order they happened without a separate sequence number.

let lastMs = 0;
let seq = 0;

function pad(n: number, width: number) {
  return n.toString(36).padStart(width, "0");
}

/**
 * `prefix_<time><seq><tail>`. Pass `at` and `n` to make the id deterministic
 * (the migration does, so running it twice writes the same ids).
 */
export function sortableId(prefix: string, at?: number, n?: number): string {
  if (at !== undefined) return `${prefix}_${pad(at, 9)}${pad(n ?? 0, 5)}0000`;
  const ms = Date.now();
  seq = ms === lastMs ? seq + 1 : 0;
  lastMs = ms;
  const tail = pad(Math.floor(Math.random() * 36 ** 4), 4);
  return `${prefix}_${pad(ms, 9)}${pad(seq, 5)}${tail}`;
}

export function randomId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
}
