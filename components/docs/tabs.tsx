"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const AI_PATH = "/docs/ai";

export function DocsTabs() {
  const pathname = usePathname();
  const tabs = [
    { href: "/docs", label: "For humans", active: pathname !== AI_PATH },
    { href: AI_PATH, label: "For AI", active: pathname === AI_PATH },
  ];
  return (
    <nav aria-label="Audience" className="-mb-px flex gap-1">
      {tabs.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.active ? "page" : undefined}
          className={`border-b-2 px-3 py-2 text-sm ${t.active ? "text-foreground border-[oklch(0.55_0.2_260)] font-medium" : "text-muted-foreground hover:text-foreground border-transparent"}`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
