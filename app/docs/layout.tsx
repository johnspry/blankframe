import type { Metadata } from "next";
import Link from "next/link";
import { MobileDocsMenu, Sidebar } from "@/components/docs/sidebar";
import { DocsTabs } from "@/components/docs/tabs";
import { PocNotice } from "@/components/site/poc-notice";
import "./docs.css";

export const metadata: Metadata = {
  title: { template: "%s · BlankFrame docs", default: "BlankFrame docs" },
  description:
    "What BlankFrame is, why it exists, and how people and AIs can build apps for it.",
};

export default function DocsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="bg-background text-foreground min-h-dvh">
      <PocNotice />
      <header className="border-border bg-background/90 sticky top-0 z-10 border-b px-6 pt-3 backdrop-blur">
        <div className="flex items-center gap-4">
          <Link href="/docs" className="font-semibold">
            BlankFrame{" "}
            <span className="text-muted-foreground font-normal">docs</span>
          </Link>
          <Link
            href="/"
            className="text-muted-foreground hover:text-foreground ml-auto text-sm"
          >
            Home
          </Link>
        </div>
        <div className="mt-1 flex items-center justify-between gap-3">
          <DocsTabs />
          <MobileDocsMenu />
        </div>
      </header>
      <div className="mx-auto flex max-w-6xl gap-10 px-6 py-8">
        <Sidebar />
        <main className="docs mx-auto max-w-3xl min-w-0 flex-1">
          {children}
        </main>
      </div>
    </div>
  );
}
