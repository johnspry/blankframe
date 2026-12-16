"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { SECTIONS } from "./nav";

/** The "For AI" tab stands alone; the human docs, Overview included, get the menu. */
const hasMenu = (pathname: string) => pathname !== "/docs/ai";

function DocsNav({ pathname }: { pathname: string }) {
  return (
    <nav aria-label="Docs" className="space-y-6 text-sm">
      {SECTIONS.map((s) => (
        <div key={s.title}>
          <p className="text-muted-foreground mb-2 text-xs font-semibold tracking-wider uppercase">
            {s.title}
          </p>
          <ul className="space-y-0.5">
            {s.pages.map((p) => {
              const active = pathname === p.href;
              return (
                <li key={p.href}>
                  <Link
                    href={p.href}
                    aria-current={active ? "page" : undefined}
                    className={`block rounded-md px-2 py-1.5 ${active ? "bg-muted text-foreground font-medium" : "text-muted-foreground hover:text-foreground"}`}
                  >
                    {p.title}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function Sidebar() {
  const pathname = usePathname();
  if (!hasMenu(pathname)) return null;
  return (
    <aside className="sticky top-28 hidden h-fit w-56 shrink-0 md:block">
      <DocsNav pathname={pathname} />
    </aside>
  );
}

/** Below tablet width the side menu is hidden, so the header gets a Menu button instead. */
export function MobileDocsMenu() {
  const pathname = usePathname();
  const ref = useRef<HTMLDetailsElement>(null);
  // Close it after moving to another page.
  useEffect(() => {
    if (ref.current) ref.current.open = false;
  }, [pathname]);
  if (!hasMenu(pathname)) return null;
  return (
    <details ref={ref} className="group md:hidden">
      <summary className="border-border flex cursor-pointer list-none items-center gap-1 rounded-md border px-2.5 py-1 text-sm [&::-webkit-details-marker]:hidden">
        Menu
        <ChevronDown
          className="size-4 transition-transform group-open:rotate-180"
          aria-hidden
        />
      </summary>
      <div className="border-border bg-background absolute inset-x-0 top-full max-h-[70dvh] overflow-y-auto border-b px-6 py-4 shadow-lg">
        <DocsNav pathname={pathname} />
      </div>
    </details>
  );
}
