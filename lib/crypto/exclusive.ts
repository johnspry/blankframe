// One writer at a time, across tabs. IndexedDB ends a transaction as soon as
// it waits on anything else, WebCrypto included, so a sealed store can't read,
// decrypt, change, encrypt and write inside one transaction. Instead every
// change runs under a Web Lock named for the database, which other tabs of
// the same BlankFrame respect too. Where Web Locks aren't available (tests in
// Node), a queue in this page does the same for one page.

const queues = new Map<string, Promise<unknown>>();

export function exclusive<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks;
  if (locks) return locks.request(name, { mode: "exclusive" }, fn);
  const prev = queues.get(name) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  queues.set(
    name,
    next.catch(() => {}),
  );
  return next;
}
