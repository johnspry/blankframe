import { DISCUSSIONS_URL } from "@/lib/site";

/** A thin strip saying this is a proof of concept, shown across the site. */
export function PocNotice() {
  return (
    <div className="border-b border-amber-200 bg-amber-50 px-6 py-2 text-center text-sm text-amber-950">
      <strong className="font-semibold">Proof of concept.</strong> BlankFrame is
      an idea being explored in the open. The demo runs on pretend services, and
      there&rsquo;s nothing real to connect to yet.{" "}
      <a
        href={DISCUSSIONS_URL}
        target="_blank"
        rel="noreferrer"
        className="font-medium underline underline-offset-2"
      >
        Tell us what you think
      </a>
    </div>
  );
}
