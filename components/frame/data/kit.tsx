"use client";
// Building blocks for the "Your data" panel: grouped lists that drill down,
// switches, one information note per page, and the stored record on detail
// pages. Kept plain on purpose.

import { Braces, ChevronRight, Info } from "lucide-react";
import { useState, type ReactNode } from "react";

/** A titled group of rows, like a settings list. */
export function Group({
  title,
  footer,
  children,
}: {
  title?: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-1.5">
      {title && (
        <h3 className="text-muted-foreground px-1 text-xs font-medium tracking-wide uppercase">
          {title}
        </h3>
      )}
      <div className="bg-card divide-border divide-y overflow-hidden rounded-xl border">
        {children}
      </div>
      {footer && (
        <p className="text-muted-foreground px-1 text-[13px] leading-snug">
          {footer}
        </p>
      )}
    </section>
  );
}

/** One row. With `onClick` it drills down and shows a chevron. */
export function Row({
  title,
  subtitle,
  value,
  onClick,
  tone,
  testId,
  icon,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  value?: ReactNode;
  onClick?: () => void;
  tone?: "danger" | "accent";
  testId?: string;
  icon?: ReactNode;
}) {
  const inner = (
    <>
      {icon && <span className="text-muted-foreground shrink-0">{icon}</span>}
      <span className="min-w-0 flex-1">
        <span
          className={`block text-[15px] leading-snug ${tone === "danger" ? "text-red-600" : tone === "accent" ? "font-medium text-[var(--bf-accent)]" : ""}`}
        >
          {title}
        </span>
        {subtitle && (
          <span className="text-muted-foreground mt-0.5 block text-[13px] leading-snug">
            {subtitle}
          </span>
        )}
      </span>
      {value !== undefined && (
        <span className="text-muted-foreground shrink-0 text-sm">{value}</span>
      )}
      {onClick && tone !== "danger" && (
        <ChevronRight
          aria-hidden
          className="text-muted-foreground/70 size-4 shrink-0"
        />
      )}
    </>
  );
  const cls = "flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-left";
  return onClick ? (
    <button
      type="button"
      data-testid={testId}
      className={`${cls} hover:bg-muted/60 focus-visible:bg-muted/60 outline-none`}
      onClick={onClick}
    >
      {inner}
    </button>
  ) : (
    <div data-testid={testId} className={cls}>
      {inner}
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-10 shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bf-accent)] disabled:opacity-40 ${checked ? "bg-[var(--bf-accent)]" : "bg-muted-foreground/30"}`}
    >
      <span
        className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-[left] ${checked ? "left-[18px]" : "left-0.5"}`}
      />
    </button>
  );
}

export function SwitchRow({
  title,
  subtitle,
  checked,
  onChange,
  disabled,
}: {
  title: string;
  subtitle?: ReactNode;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex min-h-12 items-center gap-3 px-4 py-2.5">
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] leading-snug">{title}</span>
        {subtitle && (
          <span className="text-muted-foreground mt-0.5 block text-[13px] leading-snug">
            {subtitle}
          </span>
        )}
      </span>
      <Switch
        checked={checked}
        onChange={onChange}
        label={title}
        disabled={disabled}
      />
    </div>
  );
}

/** The page's one explanation of how this part of your data works. */
export function InfoNote({ children }: { children: ReactNode }) {
  return (
    <div
      data-info="data-note"
      className="flex gap-3 rounded-xl bg-[color-mix(in_oklch,var(--bf-accent)_7%,transparent)] px-3.5 py-3 text-[13px] leading-snug"
    >
      <Info
        aria-hidden
        className="mt-px size-4 shrink-0 text-[var(--bf-accent)]"
      />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** On detail pages: the record exactly as it's stored, for anyone curious. */
export function RecordPeek({
  record,
  label = "Show the stored record",
}: {
  record: unknown;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="px-1">
      <button
        type="button"
        aria-expanded={open}
        className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-[13px] font-medium"
        onClick={() => setOpen(!open)}
      >
        <Braces aria-hidden className="size-3.5" />
        {open ? "Hide the stored record" : label}
      </button>
      {open && (
        <pre className="bg-muted mt-2 max-h-80 overflow-auto rounded-xl p-3 text-[11px] leading-snug">
          {JSON.stringify(record, null, 2)}
        </pre>
      )}
    </div>
  );
}

export function PageIntro({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="px-1">
      <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
      {children && (
        <p className="text-muted-foreground mt-1 text-[15px] leading-snug">
          {children}
        </p>
      )}
    </div>
  );
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
  });
}

export function formatMinutes(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function joinNames(list: { name: string }[]): string {
  const n = list.map((c) => c.name);
  return n.length <= 2
    ? n.join(" and ")
    : `${n.slice(0, -1).join(", ")} and ${n.at(-1)}`;
}
